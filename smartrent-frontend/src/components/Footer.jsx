import React from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Mail, Clock } from 'lucide-react';

const QUICK_LINKS = [
  { label: 'Browse Rentals', to: '/properties' },
  { label: 'List a Property', to: '/add-property' },
  { label: 'AI Recommendations', to: '/recommendations' },
  { label: 'Saved Homes', to: '/saved' }
];

const POPULAR_AREAS = [
  { label: 'Gulberg, Lahore', query: 'Gulberg' },
  { label: 'DHA Lahore', query: 'DHA' },
  { label: 'Bahria Town', query: 'Bahria Town' },
  { label: 'Johar Town', query: 'Johar Town' },
  { label: 'Askari 10', query: 'Askari 10' },
  { label: 'Askari 11', query: 'Askari 11' }
];

const Footer = () => {
  return (
    <footer
      className="border-t"
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border)',
        color: 'var(--ink-soft)'
      }}
    >
      <div className="w-full px-5 sm:px-6 lg:px-10 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10">
          {/* Brand & About */}
          <div className="lg:col-span-4 space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5 min-h-[44px]">
              <img
                src="/logo.png"
                alt="SmartRent.AI"
                className="w-8 h-8 rounded-lg object-contain"
              />
              <span
                className="text-lg font-bold tracking-tight"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
              >
                SmartRent.AI
              </span>
            </Link>
            <p className="text-sm leading-relaxed max-w-sm" style={{ color: 'var(--ink-soft)' }}>
              Lahore rental listings with fair-rent estimates, street map search, and direct owner chat.
            </p>
          </div>

          {/* Browse Links */}
          <div className="lg:col-span-3 space-y-2.5">
            <h2
              className="text-xs font-bold"
              style={{ color: 'var(--ink-soft)' }}
            >
              Browse
            </h2>
            <ul className="space-y-1 text-sm">
              {QUICK_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="inline-flex items-center min-h-[44px] hover:underline transition"
                    style={{ color: 'var(--ink)' }}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Lahore Areas */}
          <div className="lg:col-span-3 space-y-2.5">
            <h2
              className="text-xs font-bold"
              style={{ color: 'var(--ink-soft)' }}
            >
              Lahore areas
            </h2>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              {POPULAR_AREAS.map((area) => (
                <li key={area.query}>
                  <Link
                    to={`/properties?location=${encodeURIComponent(area.query)}`}
                    className="inline-flex items-center min-h-[44px] hover:underline transition"
                    style={{ color: 'var(--ink)' }}
                  >
                    {area.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Support */}
          <div className="lg:col-span-2 space-y-2.5">
            <h2
              className="text-xs font-bold"
              style={{ color: 'var(--ink-soft)' }}
            >
              Support
            </h2>
            <ul className="space-y-2 text-sm">
              <li className="flex items-start gap-2">
                <MapPin className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                <span>Lahore, Pakistan</span>
              </li>
              <li>
                <a
                  href="mailto:support@smartrent.ai"
                  className="inline-flex items-center gap-2 min-h-[44px] hover:underline"
                  style={{ color: 'var(--ink)' }}
                >
                  <Mail className="w-4 h-4 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                  <span>support@smartrent.ai</span>
                </a>
              </li>
              <li className="flex items-center gap-2 text-xs" style={{ color: 'var(--ink-faint)' }}>
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Mon–Sat, 9am–7pm PKT</span>
              </li>
            </ul>
          </div>
        </div>

        <div
          className="mt-10 pt-6 border-t flex flex-col sm:flex-row items-center justify-between gap-3 text-xs"
          style={{ borderColor: 'var(--border-soft)', color: 'var(--ink-faint)' }}
        >
          <p>© {new Date().getFullYear()} SmartRent.AI — Lahore residential rentals</p>
          <p>Direct owner contact, no broker fees</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
