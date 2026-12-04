









const mongoose = require("mongoose");

const attachmentSchema = new mongoose.Schema({
  originalName: { type: String, required: true },
  filename: { type: String, required: true },
  mimeType: { type: String, default: "application/octet-stream" },
  size: { type: Number, default: 0 },
  url: { type: String, required: true }
}, { _id: false });

const chatSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  receiver: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  message: { type: String, default: "", trim: true, maxlength: 5000 },
  messageType: { type: String, enum: ["text", "call", "voice"], default: "text" },
  replyTo: { type: mongoose.Schema.Types.ObjectId, ref: "Chat", default: null },
  reactions: [{ company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true }, emoji: { type: String, required: true, maxlength: 16 } }],
  deletedForEveryone: { type: Boolean, default: false },
  deletedAt: { type: Date, default: null },
  callId: { type: String, default: undefined },
  callType: { type: String, enum: ["audio", "video"], default: null },
  callStatus: { type: String, enum: ["missed", "completed"], default: null },
  callDuration: { type: Number, default: 0 },
  attachments: { type: [attachmentSchema], default: [] },
  delivered: { type: Boolean, default: false },
  deliveredAt: { type: Date, default: null },
  read: { type: Boolean, default: false },
  readAt: { type: Date, default: null }
}, { timestamps: true });

chatSchema.pre("validate", function (next) {
  if (!this.deletedForEveryone && !this.message?.trim() && (!this.attachments || this.attachments.length === 0)) {
    this.invalidate("message", "Message or attachment is required.");
  }
  next();
});

chatSchema.index({ sender: 1, receiver: 1, createdAt: 1 });
chatSchema.index({ receiver: 1, delivered: 1 });
chatSchema.index({ receiver: 1, read: 1 });
chatSchema.index({ callId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("Chat", chatSchema);




