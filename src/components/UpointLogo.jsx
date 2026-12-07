import React from 'react';

export default function UpointLogo({ size = 'small' }) {
  return (
    <div className={`upoint-logo ${size}`}>
      <span className="upoint-logo-u">U</span>
      <span className="upoint-logo-point">point</span>
    </div>
  );
}
