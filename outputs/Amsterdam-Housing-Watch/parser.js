// Compatibility facade: classic content scripts and existing parser consumers.
(function(root) {
  root.HousingParser = {
    clean:root.RentCafe.clean,
    parse(doc, site) {
      const adapter=root.HousingProviders[site];
      return adapter ? adapter.parse(doc) : {error:'provider',message:'未知房源平台',plans:[]};
    }
  };
})(globalThis);
