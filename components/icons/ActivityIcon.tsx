
import React from 'react';

const ActivityIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-2.236 9.168-5.514C18.378 1.23 18.73 1 19 1s.622.23 1.832.514C22.375 3.764 25.9 6 30 6h1.832a4.001 4.001 0 011.564 7.683l-2.147 6.15a1.76 1.76 0 01-3.417-.592V5.882" transform="scale(0.7) translate(-3, 0)"/>
  </svg>
);

export default ActivityIcon;
