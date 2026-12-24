const shareAlike = {license:'CC BY-SA 4.0', licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/'};
const commons = 'https://commons.wikimedia.org/wiki/File:';

// PDOK 2025_orthoHR, north up. The centre is an address reference, not a unit.
function aerial(id,subject,kind='areaPhoto'){
 return [{file:id+'.jpg',subject,kind,year:2025,author:'PDOK · Beeldmateriaal',
  source:'https://www.pdok.nl/-/luchtfoto-2025-nu-beschikbaar-bij-pdok',
  license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'}];
}

const attribution = {license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'};
const streetViews = {
 'campus-diemen': {file:'campus-diemen-front.jpg',subject:'Canvas Diemen',kind:'streetContext',
  year:2025,author:'kkbbxym · Panoramax',source:'https://panoramax.openstreetmap.fr/derivates/26/dd/7f/e4/f36c-4bcb-b492-421a2062db3b/sd.jpg',
  original:true, ...shareAlike},
 'domain-diemen': {file:'domain-diemen-front.jpg',subject:'Dalsteindreef 6002',kind:'streetPhoto',
  year:2025,author:'kkbbxym · Panoramax',source:'https://panoramax.openstreetmap.fr/derivates/27/e5/58/06/e134-4235-bc4f-2e54fd5430bf/sd.jpg',
  original:true, ...shareAlike},
 'h2s-7even': {file:'h2s-7even-front.jpg',subject:'Overschiestraat 170 B6',kind:'streetPhoto',
  year:2025,author:'Gemeente Amsterdam',source:'https://t1.data.amsterdam.nl/panorama/2025/360geo/recording_2025-08-01_09-00-55_01380/equirectangular/panorama_4000.jpg',
  panorama:true, ...attribution},
 'h2s-europahuis': {file:'h2s-europahuis-front.jpg',subject:'James Wattstraat 77-S4',kind:'streetPhoto',
  year:2025,author:'City of Amsterdam · Panoramax',source:'https://nl.panoramax.xyz/images/79/5b/42/f9/5c17-4350-82fb-80895c6679b3.jpg',
  panorama:true, ...shareAlike},
 'h2s-java': {file:'h2s-java-front.jpg',subject:'Sumatrakade / Lamonggracht',kind:'streetContext',
  year:2025,author:'City of Amsterdam · Panoramax',source:'https://nl.panoramax.xyz/images/18/78/6d/2a/82bc-4582-bfd9-6be24ea0080c.jpg',
  panorama:true, ...shareAlike},
 'h2s-sloten': {file:'h2s-sloten-front.jpg',subject:'Leuvenstraat',kind:'streetContext',
  year:2025,author:'City of Amsterdam · Panoramax',source:'https://nl.panoramax.xyz/images/8d/a7/dc/94/06b3-4855-a444-f0a53d073709.jpg',
  panorama:true, ...shareAlike},
 'h2s-twin': {file:'h2s-twin-front.jpg',subject:'Jan van Zutphenstraat 369',kind:'streetPhoto',
  year:2025,author:'Gemeente Amsterdam',source:'https://t1.data.amsterdam.nl/panorama/2025/360geo/2025_09_23_10_31_55_00331/equirectangular/panorama_4000.jpg',
  panorama:true, ...attribution},
 'h2s-wfc': {file:'h2s-wfc-front.jpg',subject:'Koningin Wilhelminaplein 29 F19',kind:'streetPhoto',
  year:2025,author:'Gemeente Amsterdam',source:'https://t1.data.amsterdam.nl/panorama/2025/360geo/2025_10_01_07_20_50_00849/equirectangular/panorama_4000.jpg',
  panorama:true, ...attribution},
 'se-amstel': {file:'se-amstel-front.jpg',subject:'Joan Muyskenweg 15-16-17',kind:'streetPhoto',
  year:2025,author:'City of Amsterdam · Panoramax',source:'https://nl.panoramax.xyz/images/91/bf/1d/2c/25fa-4523-998b-832534c6e8ee.jpg',
  panorama:true, ...shareAlike},
 'se-minervahaven': {file:'se-minervahaven-front.jpg',subject:'Moermanskkade 71a',kind:'streetPhoto',
  year:2025,author:'Gemeente Amsterdam',source:'https://t1.data.amsterdam.nl/panorama/2025/360geo/2025_09_29_07_54_42_00464/equirectangular/panorama_4000.jpg',
  panorama:true, ...attribution},
 'se-ndsm': {file:'se-ndsm-front.jpg',subject:'Tt. Vasumweg 61-63',kind:'streetPhoto',
  year:2025,author:'Gemeente Amsterdam',source:'https://t1.data.amsterdam.nl/panorama/2025/360geo/recording_2025-09-22_07-53-54_00764/equirectangular/panorama_4000.jpg',
  panorama:true, ...attribution},
 'se-zuidas': {file:'se-zuidas-front.jpg',subject:'Antonio Vivaldistraat 5-7-9',kind:'streetPhoto',
  year:2023,author:'City of Amsterdam · Panoramax',source:'https://nl.panoramax.xyz/images/19/38/2c/50/c4b3-46f3-a090-51d30b2428f4.jpg',
  panorama:true, ...shareAlike},
 'social-west': {file:'social-west-front.jpg',subject:'Van de Sande Bakhuijzenstraat 4',kind:'streetPhoto',
  year:2025,author:'City of Amsterdam · Panoramax',source:'https://nl.panoramax.xyz/api/pictures/5507eae8-2cfb-4772-b51b-5fa03bafbde8/hd.jpg',
  panorama:true, ...shareAlike},
 'xior-karspeldreef': {file:'xior-karspeldreef-front.jpg',subject:'Karspeldreef 15',kind:'streetPhoto',
  year:2025,author:'Gemeente Amsterdam',source:'https://t1.data.amsterdam.nl/panorama/2025/360geo/recording_2025-09-01_10-03-07_01241/equirectangular/panorama_4000.jpg',
  panorama:true, ...attribution},
 'xior-naritaweg': {file:'xior-naritaweg-front.jpg',subject:'Naritaweg 139-157 / Barajasweg 60-66',kind:'streetPhoto',
  year:2025,author:'Gemeente Amsterdam',source:'https://t1.data.amsterdam.nl/panorama/2025/360geo/recording_2025-07-01_08-47-56_00068/equirectangular/panorama_4000.jpg',
  panorama:true, ...attribution},
};

const additionalViews = {
 'campus-diemen': aerial('campus-diemen','Dalsteindreef 6002','sharedPhoto'),
 'domain-diemen': aerial('campus-diemen','Dalsteindreef 6002','sharedPhoto'),
 'h2s-7even': aerial('h2s-7even','7EVEN'),
 'h2s-europahuis': aerial('h2s-europahuis','Europahuis'),
 'h2s-java': aerial('h2s-java','Java Eiland / Sumatrakade'),
 'h2s-sloten': aerial('h2s-sloten','Sloten / Leuvenstraat'),
 'h2s-twin': aerial('h2s-twin','Twin'),
 'h2s-wfc': aerial('h2s-wfc','WFC Lofts'),
 'se-amstel': aerial('se-amstel','Student Experience Amsterdam Amstel'),
 'se-minervahaven': aerial('se-minervahaven','Student Experience Amsterdam Minervahaven'),
 'se-ndsm': aerial('se-ndsm','Student Experience Amsterdam NDSM'),
 'social-west': aerial('social-west','The Social Hub Amsterdam West'),
 'xior-karspeldreef': aerial('xior-karspeldreef','Xior Karspeldreef'),
 'xior-naritaweg': aerial('xior-naritaweg','Xior Naritaweg'),
 'se-zuidas': [
  {file:'se-zuidas.jpg',subject:'Ravel Residence · 2023-04-04 Easter Eggs',kind:'facadePhoto',
   year:2023,author:'Rob Oo',source:commons+'2023-04-04_Easter_Eggs.jpg',
   license:'CC BY 2.0',licenseUrl:'https://creativecommons.org/licenses/by/2.0/'}
 ],
 'domain-south-east': [
  {file:'ourdomain-north.jpg', subject:'OurDomain South East · North House', year:2021, author:'Choinowski',
   source:commons+'Amsterdam_OurDomain_North_House.jpg', ...shareAlike},
  {file:'east.jpg', subject:'OurDomain South East · East House', year:2021, author:'Choinowski',
   source:commons+'Appartementengebouw_OurDomain_Easthouse.jpg', ...shareAlike}
 ],
 'social-city': [
  {file:'social-city.jpg', subject:'The Social Hub Amsterdam City', year:2017, author:'Paul Berendsen',
   source:commons+'Wibautstraat%2C_The_Student_Hotel.jpg', ...shareAlike}
 ],
 'xior-brinktoren': [
  {file:'brinktoren.jpg', subject:'Brinktoren',kind:'constructionPhoto', year:2025, author:'MrAronymous',
   source:commons+'Brinktoren_golden_hour.jpg', license:'CC0 1.0',
   licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/'}
 ]
};

// For illustrations author, year and license identify the reference photograph.
const illustrated = new Set(['campus-diemen','h2s-java','h2s-sloten','xior-brinktoren']);
export const propertyPhotos = Object.fromEntries(
 Object.entries(additionalViews).map(([id,photos])=>{
  if(illustrated.has(id)){
   const reference=streetViews[id]||photos[0];
   const hero={...reference,kind:'aiView',file:id+'-illustration.jpg'};
   return [id,[hero,...photos.filter(p=>p!==reference)]];
  }
  return [id,streetViews[id]?[streetViews[id],...photos]:photos];
 })
);
