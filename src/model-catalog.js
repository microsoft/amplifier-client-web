// The service owns discovery. Every picker reads the same connection catalog;
// opening a picker never repairs, probes or invents another copy of it.
export function modelCatalogFor(state,provider){
 const key=provider?.sharedCatalogKey;
 return typeof key==='string'&&key?state.modelCatalogs?.[key]:undefined;
}
