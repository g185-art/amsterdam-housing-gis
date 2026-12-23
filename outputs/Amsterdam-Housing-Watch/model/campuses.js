// University visiting addresses checked 2026-12-23. PDOK/BAG address
// centroids (WGS84) are reference points, not entrances or campus boundaries.
export const campuses = Object.freeze([
  {
    id: 'uva-roeterseiland',
    name: 'UvA Roeterseilandcampus – building A',
    address: 'Nieuwe Achtergracht 166, 1018 WV Amsterdam',
    latitude: 52.3629328, longitude: 4.9119698,
    sourceUrl: 'https://www.uva.nl/en/contact/locations/roeterseilandcampus-building-a',
    coordinateSource: 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup?id=adr-48c4a585cb2650c062ab8a282030cd47'
  },
  {
    id: 'uva-science-park',
    name: 'UvA Science Park 904',
    address: 'Science Park 904, 1098 XH Amsterdam',
    latitude: 52.35441785, longitude: 4.95569396,
    sourceUrl: 'https://www.uva.nl/en/contact/locations/science-park-904',
    coordinateSource: 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup?id=adr-c100dbf7e2c7c20ca706adee2fc5d7a6'
  },
  {
    id: 'vu-main',
    name: 'VU Main Building',
    address: 'De Boelelaan 1105, 1081 HV Amsterdam',
    latitude: 52.33459148, longitude: 4.86647653,
    sourceUrl: 'https://vu.nl/en/about-vu/more-about/contact',
    coordinateSource: 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup?id=adr-d5a631590b26e27104a46f80d3c6e27a'
  }
].map(Object.freeze));
