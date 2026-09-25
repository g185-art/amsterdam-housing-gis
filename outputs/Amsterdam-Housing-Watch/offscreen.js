chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== "offscreen" || message.type !== "play-alert") return;
  const audio = document.getElementById("alert");
  audio.currentTime = 0;
  audio.play().then(() => respond({ok:true}), error => respond({ok:false, error:error.message}));
  return true;
});
