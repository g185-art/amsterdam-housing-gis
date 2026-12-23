import {messages,dataKeys} from './messages.js';
export const languages=['en','zh-CN','nl'];
const KEY='housingLanguage';
export function getLanguage(){try{const value=globalThis.localStorage?.getItem(KEY);return languages.includes(value)?value:'en';}catch{return 'en';}}
export function t(key,params={}){let text=messages[key]?.[getLanguage()] || messages[key]?.en || key;for(const [k,v] of Object.entries(params))text=text.replaceAll('{'+k+'}',String(v));return text;}
export function setLanguage(value){if(!languages.includes(value))throw Error('Unsupported language');globalThis.localStorage?.setItem(KEY,value);globalThis.dispatchEvent?.(new Event('languagechange'));}
export function time(value){return value?new Date(value).toLocaleString(getLanguage(),{timeZone:'Europe/Amsterdam',hour12:false}):t('unknown');}
export function translate(root=document){for(const n of root.querySelectorAll('[data-i18n-aria]'))n.setAttribute('aria-label',t(n.dataset.i18nAria));for(const n of root.querySelectorAll('[data-i18n-placeholder]'))n.setAttribute('placeholder',t(n.dataset.i18nPlaceholder));root.documentElement?.setAttribute('lang',getLanguage());for(const n of root.querySelectorAll('[data-i18n]'))n.textContent=t(n.dataset.i18n);}
export function initI18n(){
 if(globalThis.location?.protocol==='chrome-extension:'){
  for(const a of document.querySelectorAll('a[data-i18n="navHousing"]'))a.href='index.html';
  for(const a of document.querySelectorAll('a[data-i18n="navHistory"]'))a.href='index.html#/history';
 }
 let select=document.getElementById('language');if(!select){select=document.createElement('select');select.id='language';select.setAttribute('aria-label','Language');select.style.cssText='width:auto;max-width:150px;margin:8px;font-size:13px';
 for(const [value,label] of [['en','English'],['zh-CN','简体中文'],['nl','Nederlands']]){const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option);} (document.querySelector('header') || document.body).append(select);}
 for(const option of select.options)option.selected=option.value===getLanguage();select.onchange=()=>setLanguage(select.value);translate();globalThis.addEventListener?.('languagechange',()=>{for(const option of select.options)option.selected=option.value===getLanguage();translate();});
}

export const localizedData=value=>dataKeys[value]?t(dataKeys[value]):value;
