
import React from "react";

function CompanyList({ companies, onEdit, onDelete }) {

  return (
    <div className="list-container">

      <h2>Company List</h2>

      <table>
        <thead>
          <tr>
            <th>Company Name</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Address</th>
            <th>Industry</th>
            <th>Action</th>
          </tr>
        </thead>

        <tbody>
          {companies.length > 0 ? (
            companies.map((company) => (
              <tr key={company._id}>
                <td>{company.companyName}</td>
                <td>{company.email}</td>
                <td>{company.phone}</td>
                <td>{company.address}</td>
                <td>{company.industry}</td>

                <td>
                  <button
                    onClick={() => onEdit(company)}
                  >
                    Edit
                  </button>

                  <button
                    onClick={() => onDelete(company._id)}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan="6">
                No Companies Found
              </td>
            </tr>
          )}
        </tbody>
      </table>

    </div>
  );
}

export default CompanyList;
