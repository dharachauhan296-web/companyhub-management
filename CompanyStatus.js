
const mongoose = require("mongoose");
const companyStatusSchema = new mongoose.Schema({
  company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  companyName: { type: String, default: "Company" },
  text: { type: String, required: true, maxlength: 140 },
  background: { type: String, default: "#9333ea" },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }
}, { timestamps: true });
companyStatusSchema.index({ company: 1, createdAt: -1 });
module.exports = mongoose.model("CompanyStatus", companyStatusSchema);




