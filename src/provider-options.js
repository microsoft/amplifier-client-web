// Labels may share a display name; option values always identify a connection.
export function providerOptions(providers){
 const label=row=>row.displayName||row.id;
 const counts=new Map();
 for(const row of providers)counts.set(label(row),(counts.get(label(row))||0)+1);
 return providers.map(row=>({id:row.id,label:label(row)+(counts.get(label(row))>1?` (${row.id})`:'')}));
}
