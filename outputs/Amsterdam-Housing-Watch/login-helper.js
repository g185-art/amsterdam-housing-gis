// Only the exact official guestlogin.aspx pages receive this script. It never
// reads/stores passwords, clicks registration, requests OTPs, or submits housing.
(() => {
  const site=location.hostname.startsWith('southeast-')?'domain':'campus';
  const visible=e=>!!e && !e.disabled && e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden';
  async function run(){
    const authorization=await chrome.runtime.sendMessage({type:'login-ready',site});
    if(!authorization?.email)return;
    const report=message=>chrome.runtime.sendMessage({type:'login-result',site,message});
    const form=document.querySelector('form#Login');
    const email=form?.querySelector('input[name="Username"]');
    const next=form?.querySelector('button#SubmitLogin');
    const password=form?.querySelector('input[type="password"]');
    const challenge=Array.from(document.querySelectorAll('iframe')).some(frame=>/recaptcha\/api2\/bframe|hcaptcha|challenges\.cloudflare/i.test(frame.src) && visible(frame));
    if(challenge){await report('网站需要验证，请手动完成。本次没有填写或提交登录信息。');return;}
    if(!visible(email)||!visible(next)||visible(password)||!/^continue$/i.test(next.textContent.trim())){
      await report('登录页面不再是已核实的邮箱第一步，已交给你手动登录。');return;
    }
    // Do not overwrite an email the user has already entered.
    if(email.value && email.value.toLowerCase()!==authorization.email.toLowerCase()){
      await report('官网已有不同的登录邮箱，未覆盖，交给你确认。');return;
    }
    const destination=new URL(form.getAttribute('action') || location.href,location.href);
    if(destination.origin!==location.origin){await report('登录表单提交目标发生变化，未填写资料。');return;}
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    setter.call(email,authorization.email);email.dispatchEvent(new Event('input',{bubbles:true}));email.dispatchEvent(new Event('change',{bubbles:true}));
    // Only the observed email-continuation action, exactly once per authorized job.
    next.click();
    await report('已填写登录邮箱并点击 Continue。尚未确认登录成功；后续密码、邮件链接或验证码请在官网完成。');
  }
  setTimeout(()=>run().catch(()=>{}),1800);
})();
