// Never infer a country code. Formatting may be removed only after an explicit +.
export function normalizeWhatsAppNumber(value){
 if(typeof value!=='string'||value.length>40||!/^\+[\d ()-]+$/.test(value.trim()))throw Error('Invalid E.164 phone number');
 const number=value.trim().replace(/[ ()-]/g,'');
 if(!/^\+[1-9]\d{7,14}$/.test(number))throw Error('Invalid E.164 phone number');
 return number;
}
