// Original canal-house illustration. Run manually when the artwork changes.
import {chromium} from 'playwright';
const browser=await chromium.launch();
try{
 const page=await browser.newPage({viewport:{width:1200,height:630}});
 const house=(x,y,c,roof)=>`<g transform="translate(${x} ${y})">
 <path fill="${c}" d="M0 410 V0 ${roof} V410Z"/>
 <path stroke="#fff5d5" stroke-width="6" fill="none" d="M0 0 ${roof}"/>
 ${Array.from({length:12},(_,i)=>`<g transform="translate(${16+36*(i%3)} ${22+66*Math.floor(i/3)})"><rect width="21" height="42" fill="${i%4?'#0a3a39':'#ffda88'}" stroke="#fff4d6" stroke-width="3"/><path d="M0 15H21 M10 0V42" stroke="#fff4d6" stroke-width="2"/></g>`).join('')}
 <circle cx="62" cy="-18" r="9" fill="#fff4d6"/></g>`;
 await page.setContent(`<style>body{margin:0;background:#063f3c;color:#fcf6e5;font:26px Arial}svg{position:absolute}main{position:absolute;left:72px;top:72px}b{font-size:36px;letter-spacing:3px;color:#a8eace}h1{font-size:86px;line-height:1.01;letter-spacing:-4px;margin:60px 0 50px}footer{color:#b6ead5;font-size:27px}</style>
 <svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
 <circle cx="1000" cy="384" r="332" fill="#9bdcc6"/><circle cx="1070" cy="193" r="91" fill="#ffdc87"/>
 <path fill="#488e7d" d="M670 410L790 296L920 330L1170 184L1200 196V534H670Z"/>
 ${house(702,350,'#b86044','L62 -63L125 0')}
 ${house(833,280,'#176457','H13V-24H29V-48H45V-72H80V-48H96V-24H112V0H125')}
 ${house(964,322,'#dc8150','H16Q40 0 40 -48Q62 -86 85 -48Q85 0 109 0H125')}
 ${house(1095,262,'#16514d','L62 -66L125 0')}
 <path fill="#063f3c" d="M656 517H1200V630H656Z"/>
 <path stroke="#ffe8b1" stroke-width="7" d="M682 517H1200"/>
 <path stroke="#77c9b1" stroke-width="6" stroke-linecap="round" d="M716 546h128m34 0h207m-280 24h148m40 0h180m-450 24h58m130 0h137"/>
 <path fill="#063f3c" d="M895 186Q850 141 850 115A45 45 0 1 1 940 115Q940 141 895 186"/><circle cx="895" cy="115" r="17" fill="#ffdc87"/>
 </svg><main><b>AHI</b><h1>Amsterdam<br>Housing<br>Intelligence</h1><footer>Student housing maps &amp; local alerts</footer></main>`);
 await page.screenshot({path:'outputs/Amsterdam-Housing-Watch/website/ahi-social-v1.png'});
}finally{await browser.close()}
