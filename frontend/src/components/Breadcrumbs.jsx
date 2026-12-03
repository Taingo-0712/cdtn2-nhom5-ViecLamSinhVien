import {Link} from 'react-router-dom';

export default function Breadcrumbs({items}) {
  return <nav className="application-breadcrumbs" aria-label="Điều hướng phân cấp"><ol>
    {items.map((item,index)=><li key={item.to||item.label}>
      {index>0 && <span aria-hidden="true">/</span>}
      {index===items.length-1?<span aria-current="page">{item.label}</span>:item.to?<Link to={item.to}>{item.label}</Link>:<span>{item.label}</span>}
    </li>)}
  </ol></nav>;
}
