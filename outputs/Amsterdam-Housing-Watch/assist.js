import {SITES,expectedURL,expectedLoginURL,loginURL} from './config.js';
import {PROFILE_KEY,emptyProfile,validateProfile,loginEmail} from './profile-schema.js';
const JOBS='housingAssistJobsV1';
export async function readProfile(){return (await chrome.storage.local.get(PROFILE_KEY))[PROFILE_KEY] || emptyProfile();}
export async function writeProfile(value){const profile=validateProfile(value);await chrome.storage.local.set({[PROFILE_KEY]:profile});return profile;}
export async function clearProfile(){await chrome.storage.local.remove(PROFILE_KEY);await chrome.storage.session.remove(JOBS);}
async function jobs(){const value=(await chrome.storage.session.get(JOBS))[JOBS] || {};return Object.fromEntries(Object.entries(value).filter(([,j])=>j.expiresAt>Date.now()));}
async function putJob(tabId,job){const list=await jobs();list[tabId]={...job,expiresAt:Date.now()+120000};await chrome.storage.session.set({[JOBS]:list});}
export async function openRegistration(site){
  if(!SITES[site])throw new Error('未知公寓');
  // Observed registration route; opening the form does not create an account.
  await chrome.tabs.create({url:SITES[site].url.replace('floorplans.aspx','register.aspx'),active:true});
}
export async function launchLogin(site){
  if(!SITES[site])throw new Error('未知公寓');
  const profile=await readProfile(),email=loginEmail(profile,site);
  if(!email)throw new Error('请先填写该公寓的登录邮箱，或联系邮箱，然后保存。');
  const tab=await chrome.tabs.create({url:loginURL(site),active:true});
  await putJob(tab.id,{site,kind:'login',email,used:false});
  return tab.id;
}
export async function launchOpportunity(site,plan){
  const profile=await readProfile();
  if(!profile.automation?.openOnVacancy)return false;
  const tab=await chrome.tabs.create({url:SITES[site].url,active:true});
  await putJob(tab.id,{site,kind:'booking',plan:plan.name,used:false});
  if(['domain','campus'].includes(site) && profile.automation.loginEmailOnVacancy && loginEmail(profile,site))await launchLogin(site);
  return true;
}
export async function consumeJob(message,sender){
  const site=message.site;
  if(!SITES[site]||sender.frameId!==0||!sender.tab?.id)return {};
  const list=await jobs(),job=list[sender.tab.id];
  if(!job||job.site!==site)return {};
  if(message.type==='login-ready'){
    if(job.kind!=='login'||job.used||!expectedLoginURL(sender.url,site))return {};
    const email=job.email;job.used=true;delete job.email;await chrome.storage.session.set({[JOBS]:list});
    return {email};
  }
  if(message.type==='booking-ready'){
    if(job.kind!=='booking'||job.used||!expectedURL(sender.url,site))return {};
    job.used=true;await chrome.storage.session.set({[JOBS]:list});return {plan:job.plan};
  }
  if(message.type==='login-result'){
    if(job.kind!=='login'||!job.used||!expectedLoginURL(sender.url,site))return {};
    delete list[sender.tab.id];await chrome.storage.session.set({[JOBS]:list});
    return {result:String(message.message || '').slice(0,400)};
  }
  return {};
}
