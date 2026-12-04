
const mongoose = require("mongoose");

const DEFAULT_COLUMN_ORDER = [
  "companyName",
  "email",
  "phone",
  "address",
  "industry"
];

const companySchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: true,
      trim: true
    },

    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },

    phone: {
      type: String,
      required: true,
      trim: true,
      match: [/^[0-9]{10}$/, "Phone number must contain exactly 10 digits."]
    },

    address: {
      type: String,
      required: true,
      trim: true
    },

    industry: {
      type: String,
      required: true,
      trim: true
    },

    password: {
      type: String,
      required: true,
      trim: true
    },

    // User-wise Drag & Drop Column Order
    columnOrder: {
      type: [String],
      default: () => [...DEFAULT_COLUMN_ORDER],
      validate: {
        validator: function (value) {
          const allowed = DEFAULT_COLUMN_ORDER;

          return (
            Array.isArray(value) &&
            new Set(value).size === value.length &&
            value.every(col => allowed.includes(col))
          );
        },
        message: "Invalid column order."
      }
    },
    // User-wise Deleted Columns
deletedColumns: {
  type: [String],
  default: []
},

    // User-wise Custom Column Names
    columnLabels: {
      type: Map,
      of: {
        type: String,
        trim: true
      },
      default: () => ({})
    }

  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("Company", companySchema);
