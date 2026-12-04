
import React, { useState, useEffect } from "react";

function CompanyForm({ onSubmit, editingCompany, onCancel }) {

  const [formData, setFormData] = useState({
    companyName: "",
    email: "",
    phone: "",
    address: "",
    industry: ""
  });

  useEffect(() => {
    if (editingCompany) {
      setFormData({
        companyName: editingCompany.companyName || "",
        email: editingCompany.email || "",
        phone: editingCompany.phone || "",
        address: editingCompany.address || "",
        industry: editingCompany.industry || ""
      });
    } else {
      setFormData({
        companyName: "",
        email: "",
        phone: "",
        address: "",
        industry: ""
      });
    }
  }, [editingCompany]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(formData);
  };

  return (
    <div className="form-container">
      <h2>
        {editingCompany ? "Edit Company" : "Add Company"}
      </h2>

      <form onSubmit={handleSubmit}>
        <input
          name="companyName"
          placeholder="Company Name"
          value={formData.companyName}
          onChange={handleChange}
          required
        />

        <input
          name="email"
          type="email"
          placeholder="Email"
          value={formData.email}
          onChange={handleChange}
          required
        />

        <input
          name="phone"
          placeholder="Phone"
          value={formData.phone}
          onChange={handleChange}
          required
        />

        <input
          name="address"
          placeholder="Address"
          value={formData.address}
          onChange={handleChange}
          required
        />

        <input
          name="industry"
          placeholder="Industry"
          value={formData.industry}
          onChange={handleChange}
          required
        />

        <button type="submit">
          {editingCompany ? "Update Company" : "Add Company"}
        </button>

        {editingCompany && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </form>
    </div>
  );
}

export default CompanyForm;
