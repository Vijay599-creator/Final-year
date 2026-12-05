import React, { useEffect, useState } from 'react';
import { Activity, KeyRound, User } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import AyushmanQrCard from '../components/beneficiary/AyushmanQrCard';

export default function BeneficiaryDashboard({ onOpenSecurity }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [claims, setClaims] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      try {
        const [profileResponse, claimsResponse] = await Promise.all([
          api.get('/beneficiary/profile'), api.get('/beneficiary/claims'),
        ]);
        if (active) {
          setProfile(profileResponse.data.profile);
          setClaims(claimsResponse.data);
        }
      } catch {
        if (active) setError('Unable to load your beneficiary data.');
      }
    }
    loadDashboard();
    return () => { active = false; };
  }, [user?.id]);

  return (
    <div className="container" style={{ padding: '2rem 1.25rem' }}>
      <div className="dashboard-header">
        <div className="dashboard-title-row">
          <div>
            <span className="nha-badge">Beneficiary account</span>
            <h2>Welcome, {user?.name || 'Beneficiary'}</h2>
          </div>
          <button type="button" className="btn btn-primary" onClick={onOpenSecurity}>
            <KeyRound size={16} /> Passkey settings
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
        <AyushmanQrCard />
        <section className="card">
          <h3 className="card-title"><User size={20} /> Account details</h3>
          {profile ? (
            <dl>
              <dt>Name</dt><dd>{profile.full_name}</dd>
              <dt>Account status</dt><dd>{profile.status}</dd>
              <dt>ABHA ID entered on this profile</dt><dd>{profile.abha_id || 'Missing'}</dd>
              <dt>State</dt><dd>{profile.state_code || 'Missing'}</dd>
            </dl>
          ) : !error && <p role="status">Loading account details…</p>}
        </section>
      </div>

      <section className="card" style={{ marginTop: '1.5rem' }}>
        <h3 className="card-title"><Activity size={20} /> Claims and coverage</h3>
        {claims && <p>Live claims and coverage are unavailable in this environment.</p>}
        {!claims && !error && <p role="status">Checking claims availability…</p>}
      </section>
    </div>
  );
}
