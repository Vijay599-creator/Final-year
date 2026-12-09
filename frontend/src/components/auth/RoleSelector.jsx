import React from 'react';
import { UserCheck, Building2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

export default function RoleSelector() {
  const { selectedRole, setSelectedRole } = useAuth();

  return (
    <div className="role-selection-wrapper" role="radiogroup" aria-label="Select User Role">
      {/* Beneficiary Option */}
      <button
        type="button"
        role="radio"
        aria-checked={selectedRole === 'beneficiary'}
        className={`role-card ${selectedRole === 'beneficiary' ? 'active' : ''}`}
        onClick={() => setSelectedRole('beneficiary')}
      >
        <div className="role-icon-box">
          <UserCheck size={24} />
        </div>
        <div>
          <h3 className="role-title">Beneficiary</h3>
          <p className="role-description">
            Access your PM-JAY family health benefits, Ayushman card, and treatment history securely.
          </p>
        </div>
      </button>

      {/* Operator Option */}
      <button
        type="button"
        role="radio"
        aria-checked={selectedRole === 'operator'}
        className={`role-card ${selectedRole === 'operator' ? 'active' : ''}`}
        onClick={() => setSelectedRole('operator')}
      >
        <div className="role-icon-box">
          <Building2 size={24} />
        </div>
        <div>
          <h3 className="role-title">Operator / Hospital</h3>
          <p className="role-description">
            Secure access for authorized PM-JAY hospital kiosk operators, admins, and verifiers.
          </p>
        </div>
      </button>
    </div>
  );
}
