import React from 'react';
import './interaction-card.css';

export function InteractionCard({
  as: Tag = 'article',
  attention,
  kind,
  kindHeading = false,
  badge,
  title,
  children,
  actions,
  secondaryActions,
  extra,
  className = '',
  ...rest
}) {
  const classes = ['a-interaction-card', className].filter(Boolean).join(' ');
  return (
    <Tag className={classes} data-attention={attention || undefined} {...rest}>
      {(kind || badge) && (
        <div className="a-interaction-head">
          {kind &&
            (kindHeading ? (
              <h2 className="a-interaction-kind">{kind}</h2>
            ) : (
              <div className="a-interaction-kind">{kind}</div>
            ))}
          {badge && <span className="a-interaction-badge">{badge}</span>}
        </div>
      )}
      {title && <strong className="a-interaction-title">{title}</strong>}
      {children}
      {(actions || secondaryActions) && (
        <div className="a-interaction-actions">
          {actions}
          {secondaryActions && (
            <div className="a-interaction-actions-secondary">{secondaryActions}</div>
          )}
        </div>
      )}
      {extra}
    </Tag>
  );
}

export function InteractionNote({
  value,
  onChange,
  disabled,
  placeholder = 'Add a note (optional)\u2026',
  label = 'Note to Amplifier (optional)',
}) {
  return (
    <textarea
      className="a-interaction-note"
      aria-label={label}
      maxLength={4000}
      rows={value ? 2 : 1}
      value={value}
      disabled={disabled}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
    />
  );
}
