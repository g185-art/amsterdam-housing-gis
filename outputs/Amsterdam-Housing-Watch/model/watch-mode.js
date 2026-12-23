// Building IDs are stable even when a local watch uses a different target ID.
export const watchModes = Object.freeze({
 'domain-south-east':'watchAuto','domain-diemen':'watchAuto',
 'se-minervahaven':'watchAdvert',
 'xior-brinktoren':'watchManualOnly','xior-karspeldreef':'watchManualOnly','xior-naritaweg':'watchManualOnly',
 'se-amstel':'watchNotice','se-ndsm':'watchNotice','se-zuidas':'watchNotice',
 'social-city':'watchNotice','social-west':'watchNotice','campus-diemen':'watchNotice',
 'h2s-7even':'watchNotice','h2s-europahuis':'watchNotice','h2s-java':'watchNotice',
 'h2s-sloten':'watchNotice','h2s-twin':'watchNotice','h2s-wfc':'watchNotice'
});
export const watchMode = id => Object.hasOwn(watchModes,id) ? watchModes[id] : 'staticOnly';
