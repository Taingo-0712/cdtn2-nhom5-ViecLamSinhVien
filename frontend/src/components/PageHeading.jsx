export default function PageHeading({eyebrow,subtitle,actions,children}) {
  return <header className="page-heading">
    {eyebrow && <p className="section-kicker">{eyebrow}</p>}
    <h1>{children}</h1>
    {subtitle && <p className="page-heading-subtitle">{subtitle}</p>}
    {actions}
  </header>;
}
