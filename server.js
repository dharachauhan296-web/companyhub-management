





const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const cors = require("cors");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const connectDB = require("./config/db");
const Chat = require("./models/Chat");

const companyRoutes = require("./routes/companyRoutes");
const chatRoutes = require("./routes/chatRoutes");

const app = express();
const server = http.createServer(app);

app.use(cors({
  origin: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json());
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

const io = new Server(server, {
  cors: { origin: true, methods: ["GET", "POST"] }
});
app.set("io", io);

// One company may have multiple tabs/browsers. It becomes offline only
// after the final socket belonging to that company disconnects.
const onlineCompanies = new Map();

const getRoomId = (companyId, otherCompanyId) =>
  [String(companyId), String(otherCompanyId)].sort().join("_");

const getOnlineCompanyIds = () => Array.from(onlineCompanies.keys());

const registerCompanyOnline = (companyId, socket) => {
  const id = String(companyId);
  const wasOffline = !onlineCompanies.has(id);

  if (!onlineCompanies.has(id)) onlineCompanies.set(id, new Set());
  onlineCompanies.get(id).add(socket.id);
  socket.data.companyId = id;

  if (wasOffline) {
    io.emit("user-presence", { companyId: id, online: true, lastSeen: null });
  }

  socket.emit("presence-snapshot", { onlineCompanyIds: getOnlineCompanyIds() });
};

io.on("connection", socket => {
  console.log("Socket Connected:", socket.id);

  socket.on("join-chat", ({ companyId, otherCompanyId } = {}) => {
    if (!companyId) return;
    registerCompanyOnline(companyId, socket);
    socket.join(`company_${String(companyId)}`);
    if (otherCompanyId) socket.join(getRoomId(companyId, otherCompanyId));
  });

  socket.on("join-private-room", ({ companyId, otherCompanyId } = {}) => {
    if (!companyId || !otherCompanyId) return;
    if (String(socket.data.companyId) !== String(companyId)) return;
    socket.join(getRoomId(companyId, otherCompanyId));
  });

  socket.on("message-delivered", async ({ messageId, companyId } = {}) => {
    try {
      if (!messageId || !companyId || String(socket.data.companyId) !== String(companyId)) return;
      const updatedMessage = await Chat.findOneAndUpdate(
        { _id: messageId, receiver: companyId, delivered: false },
        { $set: { delivered: true, deliveredAt: new Date() } },
        { new: true }
      );
      if (!updatedMessage) return;
      io.to(getRoomId(updatedMessage.sender, updatedMessage.receiver)).emit("message-status-updated", {
        messageId: String(updatedMessage._id),
        delivered: true,
        read: updatedMessage.read,
        deliveredAt: updatedMessage.deliveredAt
      });
    } catch (error) {
      console.error("Message Delivered Error:", error.message);
    }
  });

  socket.on("message-read", async ({ messageId } = {}) => {
    try {
      const companyId = socket.data.companyId;
      if (!companyId || !messageId) return;
      const now = new Date();
      const updatedMessage = await Chat.findOneAndUpdate(
        { _id: messageId, receiver: companyId, read: false },
        { $set: { read: true, readAt: now, delivered: true, deliveredAt: now } },
        { new: true }
      );
      if (!updatedMessage) return;
      io.to(getRoomId(updatedMessage.sender, updatedMessage.receiver)).emit("message-status-updated", {
        messageId: String(updatedMessage._id),
        delivered: true,
        read: true,
        deliveredAt: updatedMessage.deliveredAt,
        readAt: updatedMessage.readAt
      });
    } catch (error) {
      console.error("Message Read Error:", error.message);
    }
  });

  socket.on("typing-start", ({ companyId, otherCompanyId } = {}) => {
    if (!companyId || !otherCompanyId || String(socket.data.companyId) !== String(companyId)) return;
    socket.to(getRoomId(companyId, otherCompanyId)).emit("user-typing", { companyId: String(companyId), typing: true });
  });

  socket.on("typing-stop", ({ companyId, otherCompanyId } = {}) => {
    if (!companyId || !otherCompanyId || String(socket.data.companyId) !== String(companyId)) return;
    socket.to(getRoomId(companyId, otherCompanyId)).emit("user-typing", { companyId: String(companyId), typing: false });
  });

  // AUDIO / VIDEO CALLING
  socket.on("call-user", ({ toCompanyId, callId, callType, offer, callerName } = {}) => {
    try {
      const fromCompanyId = socket.data.companyId;
      if (!fromCompanyId || !toCompanyId || !callId || !offer) return;
      const receiverSockets = onlineCompanies.get(String(toCompanyId));
      if (!receiverSockets || receiverSockets.size === 0) {
        socket.emit("call-failed", { callId, reason: "Company is offline" });
        return;
      }
      receiverSockets.forEach(targetSocketId => io.to(targetSocketId).emit("incoming-call", {
        callId, fromCompanyId, callerName: callerName || "Company",
        callType: callType === "video" ? "video" : "audio", offer
      }));
    } catch (error) {
      console.error("Call Error:", error.message);
    }
  });

  socket.on("call-answer", ({ toCompanyId, callId, answer } = {}) => {
    const fromCompanyId = socket.data.companyId;
    if (!fromCompanyId || !toCompanyId || !callId || !answer) return;
    (onlineCompanies.get(String(toCompanyId)) || new Set()).forEach(id =>
      io.to(id).emit("call-answered", { callId, fromCompanyId, answer })
    );
  });

  socket.on("call-ice-candidate", ({ toCompanyId, callId, candidate } = {}) => {
    const fromCompanyId = socket.data.companyId;
    if (!fromCompanyId || !toCompanyId || !callId || !candidate) return;
    (onlineCompanies.get(String(toCompanyId)) || new Set()).forEach(id =>
      io.to(id).emit("call-ice-candidate", { callId, fromCompanyId, candidate })
    );
  });

  socket.on("call-reject", ({ toCompanyId, callId } = {}) => {
    const fromCompanyId = socket.data.companyId;
    if (!fromCompanyId || !toCompanyId || !callId) return;
    (onlineCompanies.get(String(toCompanyId)) || new Set()).forEach(id =>
      io.to(id).emit("call-rejected", { callId, fromCompanyId })
    );
  });

  socket.on("call-end", ({ toCompanyId, callId } = {}) => {
    const fromCompanyId = socket.data.companyId;
    if (!fromCompanyId || !toCompanyId || !callId) return;
    (onlineCompanies.get(String(toCompanyId)) || new Set()).forEach(id =>
      io.to(id).emit("call-ended", { callId, fromCompanyId })
    );
  });

  socket.on("disconnect", () => {
    const companyId = socket.data.companyId;
    if (companyId && onlineCompanies.has(companyId)) {
      const sockets = onlineCompanies.get(companyId);
      sockets.delete(socket.id);
      if (sockets.size === 0) {
        onlineCompanies.delete(companyId);
        io.emit("user-presence", { companyId, online: false, lastSeen: new Date() });
      }
    }
    console.log("Socket Disconnected:", socket.id);
  });
});

app.get("/", (req, res) => res.status(200).send("Company Management API Running Successfully!"));
app.get("/api/health", (req, res) => res.status(200).json({ success: true, message: "Backend is connected successfully" }));
app.use("/api/companies", companyRoutes);
app.use("/api/chats", chatRoutes);
app.use((err, req, res, next) => {
  console.error("Server Error:", err.message);
  res.status(500).json({ success: false, message: err.message || "Internal Server Error" });
});

const PORT = process.env.PORT || 5000;
const startServer = async () => {
  try {
    await connectDB();
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log("MongoDB Connected Successfully!");
      console.log("Socket.IO Ready!");
      console.log("Chat File Upload Ready!");
      console.log("Online Presence Ready!");
      console.log("Message Delivery Tracking Ready!");
    });
  } catch (error) {
    console.error("Server Startup Failed:", error.message);
    process.exit(1);
  }
};
startServer();




