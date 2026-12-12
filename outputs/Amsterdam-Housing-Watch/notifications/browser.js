// Notification transport, independent of provider parsing and history storage.
let audioCreation;
function log(s, kind, site, message) {
  s.events.unshift({at:Date.now(), kind, site, message});
  s.events = s.events.slice(0, 100);
}
async function sound() {
  try {
    const contexts = await chrome.runtime.getContexts({contextTypes:["OFFSCREEN_DOCUMENT"]});
    if (!contexts.length) {
      audioCreation ||= chrome.offscreen.createDocument({url:"offscreen.html", reasons:["AUDIO_PLAYBACK"], justification:"在检测到房源或监测故障时播放短提示音"}).finally(() => {audioCreation = null;});
      await audioCreation;
    }
    const result = await chrome.runtime.sendMessage({type:"play-alert", target:"offscreen"});
    if (!result?.ok) throw new Error(result?.error || "声音播放未确认");
    return null;
  } catch (error) { return String(error.message || error); }
}
export async function notify(s, site, kind, message, bookingUrl=null,room=null) {
  const id=['housing',site,kind,...(room?[room]:[])].join(':');
  log(s, kind, site, message);
  if(bookingUrl){s.notificationLinks ||= {};s.notificationLinks[id]=bookingUrl;}
  try {
    const permission = await chrome.notifications.getPermissionLevel();
    if (permission !== "granted") throw new Error("Chrome 扩展通知未获允许");
    await chrome.notifications.create(id, {
      type:"basic", iconUrl:"icon.png", title:kind === "available" ? "房型出现可选入口，请立即查看" : kind === "test" ? "房源提醒测试（不是放房）" : "房源监测需要注意",
      message:message.slice(0, 2000), priority:2, requireInteraction:true, silent:!s.settings.sound
    });
    s.noticeError = null;
  } catch (error) { s.noticeError = "通知发送失败：" + error.message; log(s, "error", site, s.noticeError); }
  if (s.settings.sound) {
    const error = await sound();
    if (error) { s.noticeError = "提示音未播放：" + error; log(s, "error", site, s.noticeError); }
  }
}
