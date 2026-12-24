const shareAlike = {license:'CC BY-SA 4.0', licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/'};
const commons = 'https://commons.wikimedia.org/wiki/File:';

// PDOK 2025_orthoHR, north up. The centre is an address reference, not a unit.
function aerial(id,subject,kind='areaPhoto'){
 return [{file:id+'.jpg',subject,kind,year:2025,author:'PDOK · Beeldmateriaal',
  source:'https://www.pdok.nl/-/luchtfoto-2025-nu-beschikbaar-bij-pdok',
  license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'}];
}

export const propertyPhotos = {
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
