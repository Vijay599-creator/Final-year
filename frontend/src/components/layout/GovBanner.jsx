import React from 'react';

export default function GovBanner() {
  return (
    <div className="gov-top-banner">
      <div className="container gov-top-banner-content">
        <div className="gov-flag-title">
          <span className="gov-flag-strip" aria-hidden="true">
            <span className="saffron"></span>
            <span className="white"></span>
            <span className="green"></span>
          </span>
          <span>PM-JAY SecureTrust</span>
        </div>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <span>Academic project environment</span>
        </div>
      </div>
    </div>
  );
}
