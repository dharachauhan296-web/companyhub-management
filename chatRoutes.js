









const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const Chat = require("../models/Chat");
const Company = require("../models/Company");

const UPLOAD_DIR = path.join(__dirname, "..", "uploads", "chat");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_FILES = 10;
const blockedExtensions = [
  ".exe", ".msi", ".bat", ".cmd", ".com", ".scr", ".ps1",
  ".sh", ".php", ".js", ".html", ".htm", ".svg", ".jar", ".dll"
];

const storage = multer.diskStorage({
  destination: (req, file, callback) => callback(null, UPLOAD_DIR),
  filename: (req, file, callback) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    callback(null, `${Date.now()}-${crypto.randomBytes(12).toString("hex")}${extension}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES },
  fileFilter: (req, file, callback) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    if (blockedExtensions.includes(extension)) {
      return callback(new Error(`આ પ્રકારની file upload કરી શકાતી નથી: ${extension}`));
    }
    callback(null, true);
  }
});

const handleChatUpload = (req, res, next) => {
  upload.array("attachments", MAX_FILES)(req, res, error => {
    if (error) return res.status(400).json({ message: error.message || "File upload failed." });
    next();
  });
};

const removeUploadedFiles = files => (files || []).forEach(file => {
  if (file?.path && fs.existsSync(file.path)) {
    try { fs.unlinkSync(file.path); }
    catch (error) { console.error("Uploaded file cleanup failed:", error.message); }
  }
});

// OTHER COMPANIES + LATEST MESSAGE PREVIEW (also sorted newest first)
router.get("/companies/:companyId", async (req, res) => {
  try {
    const { companyId } = req.params;
    if (!mongoose.isValidObjectId(companyId)) return res.status(400).json({ message: "Invalid company ID." });

    const companies = await Company.find({ _id: { $ne: companyId } })
      .select("companyName email industry")
      .lean();

    const latestMessages = await Chat.aggregate([
      { $match: { $or: [
        { sender: new mongoose.Types.ObjectId(companyId) },
        { receiver: new mongoose.Types.ObjectId(companyId) }
      ] } },
      { $sort: { createdAt: -1 } },
      { $addFields: { otherCompanyId: {
        $cond: [
          { $eq: ["$sender", new mongoose.Types.ObjectId(companyId)] },
          "$receiver",
          "$sender"
        ]
      } } },
      { $group: { _id: "$otherCompanyId", lastMessage: { $first: "$$ROOT" } } }
    ]);

    const latestByCompany = new Map(latestMessages.map(item => [String(item._id), item.lastMessage]));
    const result = companies.map(company => ({
      ...company,
      lastMessage: latestByCompany.get(String(company._id)) || null
    }));

    result.sort((a, b) =>
      new Date(b.lastMessage?.createdAt || 0).getTime() -
      new Date(a.lastMessage?.createdAt || 0).getTime() ||
      String(a.companyName || "").localeCompare(String(b.companyName || ""))
    );

    res.status(200).json(result);
  } catch (error) {
    console.error("Chat Companies Error:", error);
    res.status(500).json({ message: error.message });
  }
});

// UNREAD COUNTS PER SENDER COMPANY
router.get("/unread-counts/:companyId", async (req, res) => {
  try {
    const { companyId } = req.params;
    if (!mongoose.isValidObjectId(companyId)) return res.status(400).json({ message: "Invalid company ID." });
    const unreadCounts = await Chat.aggregate([
      { $match: { receiver: new mongoose.Types.ObjectId(companyId), read: false } },
      { $group: { _id: "$sender", count: { $sum: 1 } } }
    ]);
    const counts = {};
    unreadCounts.forEach(item => { counts[String(item._id)] = item.count; });
    res.status(200).json(counts);
  } catch (error) {
    console.error("Unread Counts Error:", error);
    res.status(500).json({ message: error.message });
  }
});

// SENT MESSAGES NOT YET READ BY EACH RECEIVER (single route; no duplicate)
router.get("/sent-unread-counts/:companyId", async (req, res) => {
  try {
    const { companyId } = req.params;
    if (!mongoose.isValidObjectId(companyId)) return res.status(400).json({ message: "Invalid company ID." });
    const unreadCounts = await Chat.aggregate([
      { $match: { sender: new mongoose.Types.ObjectId(companyId), read: false } },
      { $group: { _id: "$receiver", count: { $sum: 1 } } }
    ]);
    const counts = {};
    unreadCounts.forEach(item => { counts[String(item._id)] = item.count; });
    res.status(200).json(counts);
  } catch (error) {
    console.error("Sent Unread Counts Error:", error);
    res.status(500).json({ message: error.message });
  }
});

// PRIVATE MESSAGES; mark messages addressed to current company as read
router.get("/:companyId/:otherCompanyId", async (req, res) => {
  try {
    const { companyId, otherCompanyId } = req.params;
    if (!mongoose.isValidObjectId(companyId) || !mongoose.isValidObjectId(otherCompanyId)) {
      return res.status(400).json({ message: "Invalid company ID." });
    }
    const [company, otherCompany] = await Promise.all([
      Company.exists({ _id: companyId }), Company.exists({ _id: otherCompanyId })
    ]);
    if (!company || !otherCompany) return res.status(404).json({ message: "Company not found." });

    const unreadMessages = await Chat.find({
      sender: otherCompanyId, receiver: companyId, read: false
    }).select("_id");
    const unreadMessageIds = unreadMessages.map(msg => msg._id);

    if (unreadMessageIds.length) {
      const now = new Date();
      await Chat.updateMany(
        { _id: { $in: unreadMessageIds }, sender: otherCompanyId, receiver: companyId },
        { $set: { delivered: true, deliveredAt: now, read: true, readAt: now } }
      );
      const io = req.app.get("io");
      const roomId = [String(companyId), String(otherCompanyId)].sort().join("_");
      if (io) io.to(roomId).emit("messages-read", {
        readerId: String(companyId), senderId: String(otherCompanyId),
        messageIds: unreadMessageIds.map(id => String(id))
      });
    }

    const messages = await Chat.find({ $or: [
      { sender: companyId, receiver: otherCompanyId },
      { sender: otherCompanyId, receiver: companyId }
    ] })
      .sort({ createdAt: 1 })
      .populate("sender", "companyName")
      .populate("receiver", "companyName")
      .populate("replyTo", "message sender createdAt");

    res.status(200).json(messages);
  } catch (error) {
    console.error("Chat fetch/read error:", error);
    res.status(500).json({ message: error.message });
  }
});

// SEND TEXT AND/OR ATTACHMENTS
router.post("/send", handleChatUpload, async (req, res) => {
  try {
    const { sender, receiver, message, replyTo } = req.body;
    const uploadedFiles = req.files || [];
    if (!mongoose.isValidObjectId(sender) || !mongoose.isValidObjectId(receiver)) {
      removeUploadedFiles(uploadedFiles);
      return res.status(400).json({ message: "Invalid sender or receiver ID." });
    }
    const text = String(message || "").trim();
    if (text.length > 5000) {
      removeUploadedFiles(uploadedFiles);
      return res.status(400).json({ message: "Message is too long." });
    }
    if (!text && uploadedFiles.length === 0) return res.status(400).json({ message: "Please enter a message or select an attachment." });
    if (String(sender) === String(receiver)) {
      removeUploadedFiles(uploadedFiles);
      return res.status(400).json({ message: "You cannot send a message to yourself." });
    }
    const [senderExists, receiverExists] = await Promise.all([
      Company.exists({ _id: sender }), Company.exists({ _id: receiver })
    ]);
    if (!senderExists || !receiverExists) {
      removeUploadedFiles(uploadedFiles);
      return res.status(404).json({ message: "Sender or receiver company not found." });
    }
    const attachments = uploadedFiles.map(file => ({
      originalName: file.originalname, filename: file.filename,
      mimeType: file.mimetype, size: file.size,
      url: `/uploads/chat/${file.filename}`
    }));
    const safeReplyTo = replyTo && mongoose.isValidObjectId(replyTo) ? replyTo : null;
    const replyExists = safeReplyTo ? await Chat.exists({ _id: safeReplyTo, $or: [{ sender, receiver }, { sender: receiver, receiver: sender }] }) : true;
    if (!replyExists) { removeUploadedFiles(uploadedFiles); return res.status(400).json({ message: "Reply message not found in this conversation." }); }
    const isVoice = uploadedFiles.length > 0 && uploadedFiles.every(file => String(file.mimetype || "").startsWith("audio/"));
    const newMessage = await Chat.create({
      sender, receiver, message: text, attachments, replyTo: safeReplyTo, messageType: isVoice ? "voice" : "text",
      delivered: false, deliveredAt: null, read: false, readAt: null
    });
    const populatedMessage = await Chat.findById(newMessage._id)
      .populate("sender", "companyName")
      .populate("receiver", "companyName")
      .populate("replyTo", "message sender createdAt");
    const io = req.app.get("io");
    const roomId = [String(sender), String(receiver)].sort().join("_");
    if (io) {
      io.to(roomId).emit("receive-message", populatedMessage);
      io.to(`company_${String(sender)}`).emit("chat-list-updated", populatedMessage);
      io.to(`company_${String(receiver)}`).emit("chat-list-updated", populatedMessage);
    }
    res.status(201).json({ message: "Message sent successfully.", chat: populatedMessage });
  } catch (error) {
    removeUploadedFiles(req.files || []);
    console.error("Chat send error:", error);
    res.status(500).json({ message: error.message || "Message could not be sent." });
  }
});


// MESSAGE REACTIONS (one reaction per company per message)
router.post("/:messageId/reaction", async (req, res) => {
  try {
    const { messageId } = req.params;
    const { companyId, emoji } = req.body || {};
    const allowed = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "👏"];
    if (!mongoose.isValidObjectId(messageId) || !mongoose.isValidObjectId(companyId) || !allowed.includes(emoji)) return res.status(400).json({ message: "Invalid reaction." });
    const msg = await Chat.findById(messageId);
    if (!msg || ![String(msg.sender), String(msg.receiver)].includes(String(companyId))) return res.status(404).json({ message: "Message not found." });
    msg.reactions = (msg.reactions || []).filter(item => String(item.company) !== String(companyId));
    msg.reactions.push({ company: companyId, emoji });
    await msg.save();
    const populated = await Chat.findById(msg._id).populate("sender", "companyName").populate("receiver", "companyName");
    const io = req.app.get("io");
    if (io) io.to([String(msg.sender), String(msg.receiver)].sort().join("_")).emit("message-updated", populated);
    res.json({ chat: populated });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// DELETE FOR EVERYONE (sender only; keeps a tombstone in the timeline)
router.delete("/:messageId", async (req, res) => {
  try {
    const { messageId } = req.params;
    const { companyId } = req.body || {};
    if (!mongoose.isValidObjectId(messageId) || !mongoose.isValidObjectId(companyId)) return res.status(400).json({ message: "Invalid message or company ID." });
    const msg = await Chat.findOne({ _id: messageId, sender: companyId, messageType: { $ne: "call" } });
    if (!msg) return res.status(404).json({ message: "Only your own message can be deleted." });
    msg.deletedForEveryone = true; msg.deletedAt = new Date(); msg.message = ""; msg.attachments = []; msg.reactions = [];
    await msg.save();
    const populated = await Chat.findById(msg._id).populate("sender", "companyName").populate("receiver", "companyName");
    const io = req.app.get("io");
    if (io) io.to([String(msg.sender), String(msg.receiver)].sort().join("_")).emit("message-updated", populated);
    res.json({ chat: populated });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// COMPANY STATUS: short text status, visible to other companies for 24 hours
router.post("/status", async (req, res) => {
  try {
    const { companyId, text, background } = req.body || {};
    if (!mongoose.isValidObjectId(companyId) || !String(text || "").trim() || String(text).length > 140) return res.status(400).json({ message: "Status must contain 1–140 characters." });
    const company = await Company.findById(companyId).select("companyName");
    if (!company) return res.status(404).json({ message: "Company not found." });
    const Status = require("../models/CompanyStatus");
    const status = await Status.create({ company: companyId, companyName: company.companyName, text: String(text).trim(), background: String(background || "#9333ea").slice(0, 32), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
    const io = req.app.get("io"); if (io) io.emit("company-status-updated", status);
    res.status(201).json(status);
  } catch (error) { res.status(500).json({ message: error.message }); }
});
router.get("/status", async (req, res) => {
  try {
    const Status = require("../models/CompanyStatus");
    const items = await Status.find({ expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).lean();
    res.json(items);
  } catch (error) { res.status(500).json({ message: error.message }); }
});

// SAVE AUDIO / VIDEO CALL HISTORY (one record per callId)
router.post("/call-log", async (req, res) => {
  try {
    const {
      callId, callerCompanyId, receiverCompanyId,
      callType, callStatus, callDuration
    } = req.body || {};

    if (!callId || !mongoose.isValidObjectId(callerCompanyId) || !mongoose.isValidObjectId(receiverCompanyId)) {
      return res.status(400).json({ message: "Invalid call details." });
    }
    if (String(callerCompanyId) === String(receiverCompanyId)) {
      return res.status(400).json({ message: "A company cannot call itself." });
    }
    const [callerExists, receiverExists] = await Promise.all([
      Company.exists({ _id: callerCompanyId }),
      Company.exists({ _id: receiverCompanyId })
    ]);
    if (!callerExists || !receiverExists) {
      return res.status(404).json({ message: "Caller or receiver company not found." });
    }

    const safeType = callType === "video" ? "video" : "audio";
    const safeStatus = callStatus === "completed" ? "completed" : "missed";
    const duration = safeStatus === "completed"
      ? Math.max(0, Math.min(86400, Number(callDuration) || 0))
      : 0;
    const message = safeStatus === "missed"
      ? `Missed ${safeType} call`
      : `${safeType === "video" ? "Video" : "Audio"} call • ${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, "0")}`;

    const saved = await Chat.findOneAndUpdate(
      { callId: String(callId) },
      { $setOnInsert: {
        sender: callerCompanyId,
        receiver: receiverCompanyId,
        message,
        messageType: "call",
        callId: String(callId),
        callType: safeType,
        callStatus: safeStatus,
        callDuration: duration,
        attachments: [],
        delivered: true,
        deliveredAt: new Date(),
        read: false,
        readAt: null
      } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    const populated = await Chat.findById(saved._id)
      .populate("sender", "companyName")
      .populate("receiver", "companyName");
    const io = req.app.get("io");
    const roomId = [String(callerCompanyId), String(receiverCompanyId)].sort().join("_");
    if (io) {
      io.to(roomId).emit("receive-message", populated);
      io.to(`company_${String(callerCompanyId)}`).emit("chat-list-updated", populated);
      io.to(`company_${String(receiverCompanyId)}`).emit("chat-list-updated", populated);
    }
    return res.status(200).json({ message: "Call history saved.", chat: populated });
  } catch (error) {
    console.error("Call history save error:", error);
    return res.status(500).json({ message: error.message || "Call history could not be saved." });
  }
});

module.exports = router;




