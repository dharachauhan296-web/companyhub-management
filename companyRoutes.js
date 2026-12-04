
const express = require("express");
const router = express.Router();

const Company = require("../models/Company");
const mongoose = require("mongoose");
const crypto = require("crypto");

const DEFAULT_COLUMN_ORDER = [
  "companyName",
  "email",
  "phone",
  "address",
  "industry"
];

// PASSWORD ENCRYPTION
const getPasswordKey = () => {
  const secret = process.env.PASSWORD_SECRET;

  if (!secret || !/^[0-9a-fA-F]{64}$/.test(secret)) {
    throw new Error(
      "PASSWORD_SECRET must be a 64-character hex key in .env"
    );
  }

  return Buffer.from(secret, "hex");
};

const encryptPassword = (password) => {
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv(
    "aes-256-gcm",
    getPasswordKey(),
    iv
  );

  const encrypted = Buffer.concat([
    cipher.update(password, "utf8"),
    cipher.final()
  ]);

  const tag = cipher.getAuthTag();

  return [
    iv.toString("hex"),
    tag.toString("hex"),
    encrypted.toString("hex")
  ].join(":");
};

const decryptPassword = (encryptedPassword) => {
  const [ivHex, tagHex, dataHex] =
    encryptedPassword.split(":");

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getPasswordKey(),
    Buffer.from(ivHex, "hex")
  );

  decipher.setAuthTag(Buffer.from(tagHex, "hex"));

  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final()
  ]).toString("utf8");
};

// FORMAT COMPANY RESPONSE
const formatCompany = (company) => {
  const result = company.toObject({
    flattenMaps: true
  });

  delete result.password;

  return result;
};

// 1. GET ALL COMPANIES
router.get("/", async (req, res) => {
  try {
    const companies = await Company.find()
      .select("-password")
      .sort({ createdAt: -1 });

    res.status(200).json(companies);

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});

// 2. GET SINGLE COMPANY
router.get("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid company ID"
      });
    }

    const company = await Company.findById(req.params.id);

    if (!company) {
      return res.status(404).json({
        message: "Company not found"
      });
    }

    const result = company.toObject({
      flattenMaps: true
    });

    if (result.password) {
      result.password = decryptPassword(result.password);
    }

    res.status(200).json(result);

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});

// 3. COMPANY LOGIN
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and Password are required."
      });
    }

    const company = await Company.findOne({
      email: String(email).trim().toLowerCase()
    });

    if (!company || !company.password) {
      return res.status(401).json({
        message: "Invalid Email or Password."
      });
    }

    const savedPassword = decryptPassword(
      company.password
    );

    if (savedPassword !== String(password)) {
      return res.status(401).json({
        message: "Invalid Email or Password."
      });
    }

    res.status(200).json({
      message: "Login Successful",
      company: formatCompany(company)
    });

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});

// 4. SAVE USER-WISE COLUMN ORDER
router.put("/:id/column-order", async (req, res) => {
  try {
    const { id } = req.params;
    const { columnOrder } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: "Invalid company ID"
      });
    }

    if (!Array.isArray(columnOrder)) {
      return res.status(400).json({
        message: "Column order must be an array."
      });
    }

    const isValid =
      columnOrder.length <= DEFAULT_COLUMN_ORDER.length &&
      new Set(columnOrder).size === columnOrder.length &&
      columnOrder.every(column =>
        DEFAULT_COLUMN_ORDER.includes(column)
      );

    if (!isValid) {
      return res.status(400).json({
        message: "Invalid column order."
      });
    }

    const company = await Company.findByIdAndUpdate(
      id,
      {
        $set: {
          columnOrder
        }
      },
      {
        new: true,
        runValidators: true
      }
    );

    if (!company) {
      return res.status(404).json({
        message: "Company not found"
      });
    }

    res.status(200).json({
      message: "Column order saved successfully.",
      columnOrder: company.columnOrder
    });

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});

// 5. RENAME USER-WISE COLUMN
router.put("/:id/columns/rename", async (req, res) => {
  try {
    const { id } = req.params;
    const { columnKey, newLabel } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: "Invalid company ID"
      });
    }

    if (!DEFAULT_COLUMN_ORDER.includes(columnKey)) {
      return res.status(400).json({
        message: "Invalid column."
      });
    }

    const label = String(newLabel || "").trim();

    if (!label) {
      return res.status(400).json({
        message: "Column name cannot be empty."
      });
    }

    if (label.length > 40) {
      return res.status(400).json({
        message: "Column name must be under 40 characters."
      });
    }

    const company = await Company.findById(id);

    if (!company) {
      return res.status(404).json({
        message: "Company not found."
      });
    }

    if (!company.columnOrder.includes(columnKey)) {
      return res.status(400).json({
        message: "This column has been deleted."
      });
    }

    const labels = company.columnLabels || new Map();

    const duplicate = company.columnOrder.some(key => {
      if (key === columnKey) return false;

      const existingLabel =
        labels.get(key) ||
        DEFAULT_COLUMN_ORDER.includes(key) && {
          companyName: "Company Name",
          email: "Email",
          phone: "Phone",
          address: "Address",
          industry: "Industry"
        }[key];

      return String(existingLabel || "").toLowerCase() ===
        label.toLowerCase();
    });

    if (duplicate) {
      return res.status(400).json({
        message: "This column name is already in use."
      });
    }

    company.set(`columnLabels.${columnKey}`, label);

company.markModified("columnLabels");

await company.save();
    res.status(200).json({
      message: "Column renamed successfully.",
      columnKey,
      newLabel: label,
      columnLabels: Object.fromEntries(
        company.columnLabels.entries()
      )
    });

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});


// 6. DELETE USER-WISE COLUMN
router.delete("/:id/columns/:columnKey", async (req, res) => {
  try {
    const { id, columnKey } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid company ID" });
    }

    if (!DEFAULT_COLUMN_ORDER.includes(columnKey)) {
      return res.status(400).json({ message: "Invalid column." });
    }

    const company = await Company.findById(id);

    if (!company) {
      return res.status(404).json({ message: "Company not found." });
    }

    if (!company.columnOrder.includes(columnKey)) {
      return res.status(404).json({ message: "Column not found." });
    }

    company.columnOrder = company.columnOrder.filter(
      key => key !== columnKey
    );

    if (!company.deletedColumns.includes(columnKey)) {
      company.deletedColumns.push(columnKey);
    }

    await company.save();

    res.status(200).json({
      message: "Column deleted successfully.",
      columnOrder: company.columnOrder,
      deletedColumns: company.deletedColumns
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});


// 7. RESTORE SELECTED DELETED COLUMNS
router.put("/:id/columns/restore", async (req, res) => {
  try {
    const { id } = req.params;
    const { columnKeys } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: "Invalid company ID"
      });
    }

    if (!Array.isArray(columnKeys) || columnKeys.length === 0) {
      return res.status(400).json({
        message: "Please select columns to restore."
      });
    }

    if (
      new Set(columnKeys).size !== columnKeys.length ||
      !columnKeys.every(key => DEFAULT_COLUMN_ORDER.includes(key))
    ) {
      return res.status(400).json({
        message: "Invalid columns selected."
      });
    }

    const company = await Company.findById(id);

    if (!company) {
      return res.status(404).json({
        message: "Company not found."
      });
    }

    const deleted = company.deletedColumns || [];

    const validRestore = columnKeys.filter(key =>
      deleted.includes(key)
    );

    if (validRestore.length !== columnKeys.length) {
      return res.status(400).json({
        message: "Some selected columns are not deleted."
      });
    }

    const allColumns = [
      ...company.columnOrder,
      ...validRestore
    ];

    company.columnOrder = DEFAULT_COLUMN_ORDER.filter(key =>
      allColumns.includes(key)
    );

    company.deletedColumns = deleted.filter(key =>
      !validRestore.includes(key)
    );

    await company.save();

    res.status(200).json({
      message: "Selected columns restored successfully.",
      columnOrder: company.columnOrder,
      deletedColumns: company.deletedColumns,
      columnLabels: Object.fromEntries(
        company.columnLabels.entries()
      )
    });

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});

// 7. ADD COMPANY
router.post("/", async (req, res) => {
  try {
    const {
      companyName,
      email,
      phone,
      password,
      address,
      industry
    } = req.body;

    if (!/^[0-9]{10}$/.test(String(phone || ""))) {
      return res.status(400).json({
        message: "Phone number must contain exactly 10 digits."
      });
    }

    if (!password || !String(password).trim()) {
      return res.status(400).json({
        message: "Password is required."
      });
    }

    const company = await Company.create({
      companyName,
      email,
      phone,
      password: encryptPassword(String(password)),
      address,
      industry
    });

    res.status(201).json({
      message: "Company added successfully",
      company: formatCompany(company)
    });

  } catch (error) {
    res.status(400).json({
      message: error.message
    });
  }
});

// 8. UPDATE COMPANY
router.put("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid company ID"
      });
    }

    const {
      companyName,
      email,
      phone,
      password,
      address,
      industry
    } = req.body;

    if (
      phone !== undefined &&
      !/^[0-9]{10}$/.test(String(phone || ""))
    ) {
      return res.status(400).json({
        message: "Phone number must contain exactly 10 digits."
      });
    }

    const updateData = {
      companyName,
      email,
      phone,
      address,
      industry
    };

    Object.keys(updateData).forEach(key => {
      if (updateData[key] === undefined) {
        delete updateData[key];
      }
    });

    if (password !== undefined && String(password).trim()) {
      updateData.password = encryptPassword(
        String(password)
      );
    }

    const company = await Company.findByIdAndUpdate(
      req.params.id,
      {
        $set: updateData
      },
      {
        new: true,
        runValidators: true
      }
    );

    if (!company) {
      return res.status(404).json({
        message: "Company not found"
      });
    }

    res.status(200).json({
      message: "Company updated successfully",
      company: formatCompany(company)
    });

  } catch (error) {
    res.status(400).json({
      message: error.message
    });
  }
});

// 9. DELETE COMPANY
router.delete("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid company ID"
      });
    }

    const company = await Company.findByIdAndDelete(
      req.params.id
    );

    if (!company) {
      return res.status(404).json({
        message: "Company not found"
      });
    }

    res.status(200).json({
      message: "Company deleted successfully"
    });

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});

module.exports = router;
