const DATA={}; let view="home", currentPlayer="", liveTimer=null, rankingFormat="T20", recordFormat="T20";
let BALL_DELAY_SECONDS=25;
let TOSS_BREAK_SECONDS=250;
let INNINGS_BREAK_SECONDS=900;
let OVER_BREAK_SECONDS=60;
let app=document.getElementById("app");
const CLOUD_API="/api/matches";
let CLOUD_MATCHES=[];
let MANAGED_PLAYERS=[];
let MANAGED_RANKINGS=[];
let publicRankingFormat="Test";
let publicRankingCategory="batting";
let adminSection="dashboard";
let managedFormat="Test";
let selectedManagedId="";
let rankingAdminFormat="Test";
let rankingAdminCategory="batting";
let editingRankingPlayerId="";
let tournamentList=[];
let selectedTournamentId="";
let tournamentResetMessage="";
let TOURNAMENT_DATA={tournaments:[],team_stats:[],player_stats:[],rankings:[]};
let selectedPublicTournamentId="";
let scoreTab="summary";
let commentaryFilter="all";
let scorecardExpandedInnings=new Set([1,2]);
let seriesTournamentFilter="All";
let seriesFormatFilter="All";
async function cloudMatches(){
  try{
    const r=await fetch(CLOUD_API,{method:"GET",cache:"no-store"});
    const raw=await r.text();

    if(!r.ok)throw new Error(raw||"Could not load matches from shared server.");

    let rows=[];
    try{
      rows=raw?JSON.parse(raw):[];
    }catch(e){
      throw new Error("Server returned invalid match data.");
    }

    if(!Array.isArray(rows)){
      rows=Array.isArray(rows.matches)?rows.matches:[];
    }

    CLOUD_MATCHES=rows.map(x=>{
      const match=x?.match_json||x;
      if(match&&!match.match_id&&x?.id)match.match_id=x.id;
      return match;
    }).filter(Boolean);
    return CLOUD_MATCHES;
  }catch(e){
    console.warn("Shared match server unavailable:",e);
    throw e;
  }
}
async function adminCloud(method,body,id=""){
  const url=id?`${CLOUD_API}?id=${encodeURIComponent(id)}`:CLOUD_API;

  const options={
    method,
    headers:{
      "Content-Type":"application/json"
    }
  };

  if(body!==null&&body!==undefined){
    options.body=JSON.stringify(body);
  }

  let r;
  try{
    r=await fetch(url,options);
  }catch(e){
    throw new Error(
      "Shared upload API is unavailable. Open the deployed Vercel site or run this project with `vercel dev`."
    );
  }
  const raw=await r.text();

  let data={};
  try{
    data=raw?JSON.parse(raw):{};
  }catch(e){
    data={error:raw};
  }

  if(!r.ok){
    throw new Error(data.error||data.message||raw||"Cloud request failed");
  }

  return data;
}

const TEAM_MAP={
 "Galgotia College Cricket Club":"GCET","Galgotia College":"GCET","GCCC":"GCET","GCET":"GCET",
 "GL Bajaj Cricket Club":"GLB","GL Bajaj":"GLB","GLB":"GLB",
 "ABES Cricket Club":"ABES","ABES":"ABES",
 "JSS Greater Noida Cricket Club":"JSS","JSS":"JSS",
 "KCC Cricket Club":"KCC","KCC":"KCC"
};
const LOGOS={GCET:"assets/logos/GCET.png",GLB:"assets/logos/GLB.png",ABES:"assets/logos/ABES.png",JSS:"assets/logos/JSS.png",KCC:"assets/logos/KCC.png"};

function esc(x){return String(x??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]))}
function st(x){return TEAM_MAP[String(x||"").trim()]||String(x||"").trim()}
function fmt(x){return Number(x||0).toLocaleString("en-IN")}
function logo(t,cls="team-logo"){return `<img class="${cls}" src="${LOGOS[st(t)]||""}" alt="${esc(st(t))}">`}
function closeMenu(){
  document.getElementById("drawer")?.classList.remove("open");
  document.getElementById("overlay")?.classList.remove("show");
}
function openMenu(){
  document.getElementById("drawer")?.classList.add("open");
  document.getElementById("overlay")?.classList.add("show");
}
function navigate(v){
  if(!v)return;
  view=v;
  closeMenu();
  render();
  window.scrollTo?.(0,0);
}
function initNavigation(){
  if(window.__nicaNavigationReady)return;
  window.__nicaNavigationReady=true;
  document.querySelectorAll("[data-view]").forEach(button=>{
    button.addEventListener("click",event=>{
      event.preventDefault();
      navigate(button.dataset.view);
    });
  });
  document.getElementById("menuBtn")?.addEventListener("click",event=>{
    event.preventDefault();
    openMenu();
  });
  document.getElementById("closeMenu")?.addEventListener("click",event=>{
    event.preventDefault();
    closeMenu();
  });
  document.getElementById("overlay")?.addEventListener("click",event=>{
    event.preventDefault();
    closeMenu();
  });
  window.addEventListener("popstate",()=>{
    if(view==="live"){
      const tab=scoreTabFromHash();
      if(tab)scoreTab=tab;
      renderLive(getActiveMatch());
    }
  });
}
function scrollToScorecard(id,btn){
  const tab=id.replace("score-","");
  setScoreTab(tab);
}
Object.assign(window,{
  navigate,
  openMenu,
  closeMenu,
  scrollToScorecard,
  setScoreTab,
  setCommentaryFilter,
  toggleInnings,
  setSeriesFilter,
  setSelectedTournament,
  resetSelectedTournament,
  setPublicTournament
});

function head(title,sub=""){return `<div class="page-head"><div><h1>${esc(title)}</h1>${sub?`<div class="muted">${esc(sub)}</div>`:""}</div></div>`}
function table(h,rows){const body=Array.isArray(rows)?rows.join(""):String(rows??"");return `<div class="table-wrap"><table class="table"><thead><tr>${h.map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`}
function player(name){currentPlayer=name;view="player";render()}
function playerLink(name){
 const argument=JSON.stringify(String(name??"")).replace(/</g,"\\u003c");
 return `<a href="#" onclick="player(${esc(argument)});return false">${esc(name)}</a>`;
}

async function loadData(){
 const names=["players_format","career_records","ratings","batting_rankings","bowling_rankings","catches","teams","squads","opponent_records","live_matches"];
 for(const n of names){try{DATA[n]=await fetch(`data/${n}.json`,{cache:"no-store"}).then(r=>r.json())}catch(e){DATA[n]=[]}}
 const local=JSON.parse(localStorage.getItem("nict_uploaded_matches")||"[]");
 if(Array.isArray(local)&&local.length)DATA.live_matches=local;
 const savedCareer=JSON.parse(localStorage.getItem("nict_career_records")||"null");
 const savedFormats=JSON.parse(localStorage.getItem("nict_players_format")||"null");
 if(savedCareer)DATA.career_records=savedCareer;
 if(savedFormats)DATA.players_format=savedFormats;
 try{
   const [players,rankings]=await Promise.all([
     fetch("/api/players",{cache:"no-store"}).then(response=>response.ok?response.json():[]),
     fetch("/api/rankings",{cache:"no-store"}).then(response=>response.ok?response.json():{rankings:[]})
   ]);
   if(Array.isArray(players))MANAGED_PLAYERS=players;
   if(Array.isArray(rankings.rankings))MANAGED_RANKINGS=rankings.rankings;
 }catch(error){console.warn("Managed records unavailable:",error)}
 try{
   const response=await fetch("/api/tournaments",{cache:"no-store"});
   if(response.ok){
     const result=await response.json();
     TOURNAMENT_DATA={
       tournaments:Array.isArray(result.tournaments)?result.tournaments:[],
       team_stats:Array.isArray(result.team_stats)?result.team_stats:[],
       player_stats:Array.isArray(result.player_stats)?result.player_stats:[],
       rankings:Array.isArray(result.rankings)?result.rankings:[]
     };
     if(!selectedPublicTournamentId&&TOURNAMENT_DATA.tournaments.length){
       selectedPublicTournamentId=TOURNAMENT_DATA.tournaments[0].id;
     }
   }
 }catch(error){console.warn("Tournament data unavailable:",error)}
 loadSavedPerformance();
 try{
   const cloud=await cloudMatches();
   if(Array.isArray(cloud)&&cloud.length){
     DATA.live_matches=cloud;
     localStorage.setItem("nict_uploaded_matches",JSON.stringify(cloud));
   }
 }catch(e){console.warn("Cloud initial load failed",e)}
 try{
   const response=await fetch("/api/stats",{cache:"no-store"});
   if(response.ok){
     const snapshot=await response.json();
     if(snapshot.career_records)DATA.career_records=snapshot.career_records;
     if(snapshot.players_format)DATA.players_format=snapshot.players_format;
     if(snapshot.batting_rankings)DATA.batting_rankings=snapshot.batting_rankings;
     if(snapshot.bowling_rankings)DATA.bowling_rankings=snapshot.bowling_rankings;
     if(snapshot.ratings)DATA.ratings=snapshot.ratings;
     if(snapshot.opponent_records)DATA.opponent_records=snapshot.opponent_records;
   }
 }catch(error){console.warn("Automatic statistics snapshot unavailable:",error)}
 selectSharedMatchFromURL();
 startCloudPolling();
 render();
}

function startCloudPolling(){
 if(window.__nictCloudPoll)return;
 window.__nictCloudPoll=setInterval(async()=>{
   try{
     const cloud=await cloudMatches();
     if(Array.isArray(cloud)&&cloud.length){
       DATA.live_matches=cloud;
       localStorage.setItem("nict_uploaded_matches",JSON.stringify(cloud));
       if(view==="live"){renderLive(getActiveMatch())}
       if(view==="matches"){matches()}
       if(view==="admin"){renderAdminMatches()}
     }
   }catch(e){console.warn("Cloud polling failed",e)}
 },3000);
}

function selectSharedMatchFromURL(){
  if(window.__nicaSharedMatchApplied)return;
  window.__nicaSharedMatchApplied=true;
  const id=new URLSearchParams(location.search).get("match");
  if(!id)return;
  const idx=(DATA.live_matches||[]).findIndex(x=>String(x.match_id||x.id||"")===String(id));
  if(idx>=0){
    localStorage.setItem("nict_active_match_id",String(id));
    localStorage.setItem("nict_active_match",String(idx));
    view="live";
  }
}
function render(){
  selectSharedMatchFromURL();
 if(view==="home")return home(); if(view==="live")return live(); if(view==="matches")return matches();
 if(view==="teams")return teamsPage(); if(view==="players")return playersPage(); if(view==="player")return playerPage();
 if(view==="rankings"||view==="playerRankings")return publicRankings();
 if(view==="batRankings")return battingRankings(); if(view==="bowlRankings")return bowlingRankings(); if(view==="allRoundRankings")return allRoundRankings();
 if(view==="records")return records(); if(view==="careerRecords")return careerRecords(); if(view==="centuryRecords")return leader("hundreds","Most Centuries");
 if(view==="fiftyRecords")return leader("fifty_plus","Most 50+ Scores"); if(view==="sixRecords")return leader("sixes","Most Sixes");
 if(view==="fourRecords")return leader("fours","Most Fours"); if(view==="wicketRecords")return leader("wickets","Most Wickets");
 if(view==="catchRecords")return catchesPage(); if(view==="pointTable")return pointTable(); if(view==="headToHead")return headToHead();
 if(view==="stats")return stats(); if(view==="admin")return admin();
}

function home(){
 const m=DATA.live_matches?.[0];
 app.innerHTML=head("NICA Cricket Association","Live cricket, player career statistics, rankings and tournament records")+
 `<div class="grid">
  <div class="card"><h3>Players</h3><div class="big">${DATA.career_records.length}</div><span class="muted">20 players per team</span></div>
  <div class="card"><h3>Teams</h3><div class="big">${DATA.teams.length}</div><span class="muted">GCET · GLB · ABES · JSS · KCC</span></div>
  <div class="card"><h3>Formats</h3><div class="big">3</div><span class="muted">Test · ODI · T20</span></div>
 </div>
 <div class="section">${m?matchHero(m):`<div class="card empty">No live match</div>`}</div>
 <div class="section"><h2>Quick access</h2><div class="tabs"><button onclick="navigate('batRankings')">Batsman Rankings</button><button onclick="navigate('bowlRankings')">Bowling Rankings</button><button onclick="navigate('careerRecords')">Career Records</button><button onclick="navigate('centuryRecords')">Most Centuries</button><button onclick="navigate('fiftyRecords')">Most 50+ Scores</button></div></div>`;
}
function matchHero(m){
 const a=st(m.team_a),b=st(m.team_b);
 return `<div class="scorehero"><div class="match-banner"><div><div class="meta">${esc(m.format||"Match")} · ${esc(m.match_id||"")}</div><h2>${esc(a)} vs ${esc(b)}</h2><div class="meta">${esc(m.venue||"Noida Intercollege Cricket Ground")}</div></div><div class="team-logos">${logo(a)}${logo(b)}</div></div><div style="margin-top:15px"><button class="btn" onclick="navigate('live')">Open Live Scorecard</button> <button class="btn secondary" onclick="navigator.clipboard?.writeText(location.origin+location.pathname+'?match='+encodeURIComponent(m.match_id||''))">Copy Live Link</button></div></div>`
}
function matches(){
 const rows=(DATA.live_matches||[]).map((m,i)=>`<tr><td>${esc(m.match_id||"MATCH-"+(i+1))}</td><td>${esc(m.format||"")}</td><td><b>${esc(st(m.team_a))}</b> vs <b>${esc(st(m.team_b))}</b></td><td><span class="pill ${m.status==="completed"?"":"live-pill"}">${esc(m.status||"Replay")}</span></td><td><button class="btn" onclick="startLive(${i})">Watch</button></td></tr>`);
 app.innerHTML=head("Matches","Every uploaded match is normalized to short team names")+table(["Match","Format","Teams","Status",""],rows);
}
function startLive(i){const m=DATA.live_matches?.[i];if(!m)return;localStorage.setItem("nict_active_match_id",String(m.match_id||m.file_name||""));localStorage.setItem("nict_active_match",String(i));view="live";render()}

function getActiveMatch(){
 const id=localStorage.getItem("nict_active_match_id")||new URLSearchParams(location.search).get("match")||"";
 if(id){
   const byId=(DATA.live_matches||[]).find(x=>String(x.match_id||x.id||"")===String(id));
   if(byId)return byId;
 }
 const i=Number(localStorage.getItem("nict_active_match")||0);
 return DATA.live_matches?.[i]||DATA.live_matches?.[0];
}

let replayStart=Number(localStorage.getItem("nict_replay_start")||0);
function live(){
 const m=getActiveMatch(); if(!m){app.innerHTML=head("Live Scores")+"<div class='card empty'>No match loaded.</div>";return}
 const hashTab=scoreTabFromHash();
 if(hashTab)scoreTab=hashTab;
 if(!replayStart){replayStart=Date.now();localStorage.setItem("nict_replay_start",String(replayStart))}
 if(!liveTimer)liveTimer=setInterval(()=>{if(view==="live"){const active=getActiveMatch();if(active)renderLive(active)}},1000);
 renderLive(m);
}
function validScoreTab(tab){
 return ["summary","scorecard","commentary","discussions","match-stats","series-stats"].includes(tab);
}
function scoreTabFromHash(){
 const tab=String(location.hash||"").replace(/^#score-/,"");
 return validScoreTab(tab)?tab:"";
}
function setScoreTab(tab,push=true){
 if(!validScoreTab(tab))return;
 scoreTab=tab;
 if(push){
   history.pushState({scoreTab:tab},"",`${location.pathname}${location.search}#score-${tab}`);
 }
 if(view==="live")renderLive(getActiveMatch());
}
function setCommentaryFilter(filter){
 commentaryFilter=filter;
 if(view==="live")renderLive(getActiveMatch());
}
function toggleInnings(innings){
 const n=Number(innings);
 if(scorecardExpandedInnings.has(n))scorecardExpandedInnings.delete(n);
 else scorecardExpandedInnings.add(n);
 if(view==="live")renderLive(getActiveMatch());
}
function setSeriesFilter(kind,value){
 if(kind==="tournament")seriesTournamentFilter=String(value||"All");
 if(kind==="format")seriesFormatFilter=String(value||"All");
 if(view==="live")renderLive(getActiveMatch());
}
function deriveInningsOrder(m){
 const copy=m||{};
 const teamA=st(copy.team_a||""),teamB=st(copy.team_b||"");
 const valid=t=>t&&[teamA,teamB].includes(st(t));
 let first=st(copy.batting_first||""),second=st(copy.batting_second||"");
 const sources=[Array.isArray(copy.innings)?copy.innings:[],Array.isArray(copy.innings_summary)?copy.innings_summary:[]];
 for(const list of sources){
   const sorted=[...list].sort((x,y)=>Number(x.innings||0)-Number(y.innings||0));
   if(!valid(first)&&sorted[0])first=st(sorted[0].batting_team||sorted[0].team||"");
   if(!valid(second)&&sorted[1])second=st(sorted[1].batting_team||sorted[1].team||"");
 }
 const ds=Array.isArray(copy.deliveries)?copy.deliveries:[];
 if(!valid(first)){const d=ds.find(x=>Number(x.innings||1)===1);first=st(d?.batsman_team||d?.batting_team||"")}
 if(!valid(second)){const d=ds.find(x=>Number(x.innings||1)===2);second=st(d?.batsman_team||d?.batting_team||"")}
 if(!valid(first)&&valid(second))first=second===teamA?teamB:teamA;
 if(!valid(second)&&valid(first))second=first===teamA?teamB:teamA;
 if(!valid(first))first=teamA;
 if(!valid(second))second=first===teamA?teamB:teamA;
 return {first,second};
}
function normalizedMatch(m){
 const copy=JSON.parse(JSON.stringify(m));
 let a=st(copy.team_a),b=st(copy.team_b);
 if((!a)||(!b)){
   const source=(copy.file_name||copy.match_id||"");
   const match=source.match(/([^/\\]+?)_vs_([^/\\]+?)(?:\.json)?$/i);
   if(match){a=st(match[1]);b=st(match[2])}
 }
 copy.team_a=a||"GCET";copy.team_b=b||"GLB";copy.deliveries=Array.isArray(copy.deliveries)?copy.deliveries:[];
 const toss=copy.toss||{};copy.toss_winner=copy.toss_winner||toss.winner||toss.team||toss.won_by||"";copy.toss_decision=copy.toss_decision||toss.decision||toss.choice||toss.elected_to||"";
 const order=deriveInningsOrder(copy);
 copy.batting_first=order.first;copy.batting_second=order.second;copy.innings_order=[order.first,order.second];
 copy.deliveries=copy.deliveries.map(d=>{
   const inn=Number(d?.innings||1);
   const batting=st(d?.batsman_team||d?.batting_team||"")||(inn===1?order.first:order.second);
   const bowling=st(d?.bowling_team||"")||(batting===copy.team_a?copy.team_b:copy.team_a);
   return {...d,batsman_team:batting,bowling_team:bowling};
 });
 return copy;
}
function tossSummary(m){if(!m.toss_winner)return "Toss result not available";const decision=String(m.toss_decision||"").toLowerCase();return `${st(m.toss_winner)} won the toss and chose to ${decision.includes("bowl")||decision.includes("field")?"bowl":"bat"}`}
function careerFormat(format){return /t20/i.test(String(format||""))?"T20":/odi/i.test(String(format||""))?"ODI":"Test"}
function matchResultText(m,shown){
  if(!shown.length||shown.length<(m.deliveries||[]).length)return "";
  return deriveCompletedMatchResult({
    ...m,
    deliveries:shown
  }).text||"";
}
function chaseSummary(ds,m,state){
  if(state.innings!==2||!ds.some(d=>Number(d.innings||1)===2))return "";
  const firstInnings=calcMatch(ds,m,1);
  const needed=Math.max(0,firstInnings.runs+1-state.runs);
  if(!needed)return `${state.team} reached the target`;
  const limit=state.maxOvers===null?null:Math.max(0,state.maxOvers*6-state.legalBalls);
  const runLabel=`${needed} run${needed===1?"":"s"}`;
  if(limit===null)return `Need ${runLabel} to win`;
  const ballLabel=`${limit} legal ball${limit===1?"":"s"}`;
  return `Need ${runLabel} from ${ballLabel} to win`;
}


function milestoneDelivery(ds,index){
  const d=ds[index];
  const out={...d};
  const innings=Number(d?.innings||1);
  const batter=st(d.batsman||d.striker||"");
  const bowler=st(d.bowler||"");

  let batterBefore=0,batterAfter=0;
  let bowlerBefore=0,bowlerAfter=0;

  for(let i=0;i<=index;i++){
    const x=ds[i];
    if(Number(x?.innings||1)!==innings)continue;

    if(st(x.batsman||x.striker)===batter){
      const r=Number(x.runs_off_bat??x.runs??0);
      batterAfter+=r;
      if(i<index)batterBefore+=r;
    }

    if(st(x.bowler)===bowler){
      const wt=String(x.wicket_type||x.dismissal_type||"").toLowerCase();
      if(
        Number(x.wicket||0)>0 &&
        !/run.?out|retired|obstructing|timed.?out/i.test(wt)
      ){
        bowlerAfter+=Number(x.wicket||0);
        if(i<index)bowlerBefore+=Number(x.wicket||0);
      }
    }
  }

  out.batter_50=batterBefore<50&&batterAfter>=50;
  out.batter_100=batterBefore<100&&batterAfter>=100;
  out.bowler_5_wickets=bowlerBefore<5&&bowlerAfter>=5;

  return out;
}
function renderLive(raw){
  const m=normalizedMatch(raw);
  const ds=m.deliveries||[];
  const replayKey=`nict_replay_start_v2_${m.match_id||m.id||"default"}`;
  let replayStarted=Number(localStorage.getItem(replayKey)||0);
  if(!replayStarted){
    replayStarted=Date.now()-(String(m.status||"").toLowerCase()==="completed"
      ?(TOSS_BREAK_SECONDS+BALL_DELAY_SECONDS)*1000
      :0);
    localStorage.setItem(replayKey,String(replayStarted));
  }
  const elapsed=Math.max(0,m.started_at
    ?(Date.now()-new Date(m.started_at).getTime())/1000
    :(Date.now()-replayStarted)/1000);
  const replayState=getReplayState(ds,elapsed,m);
  const shown=ds.slice(0,replayState.idx);
  const prepared=shown.map((d,i)=>({...d,display_ball:computedBallLabel(ds,i)}));
  const state=calcMatch(prepared,m);
  const finished=shown.length===ds.length&&ds.length>0;
  const resultText=finished?matchResultText(m,shown):"";
  const displayedResult=resultText||m.result||"";
  const statusLabel=matchStatusLabel(m,resultText,replayState.event);
  const testSession=testSessionForDelivery(prepared,Math.max(0,prepared.length-1),m);
  const eventText=displayedResult||chaseSummary(prepared,m,state)||(replayState.event?.type==="innings_break"?eventLabel(replayState.event):"")||tossSummary(m);
  const context={
    m,ds,shown,prepared,state,replayState,finished,resultText:displayedResult,statusLabel,eventText,testSession,
    scoreTab,commentaryFilter,scorecardExpandedInnings,seriesTournamentFilter,seriesFormatFilter,
    DATA,managedPlayers:MANAGED_PLAYERS,
    helpers:{
      esc,st,fmt,logo,careerFormat,calcMatch,playerLink,ballChip,commentaryHTML,
      milestoneDelivery,deliveryExtrasBreakdown,legalBall,tossSummary
    }
  };
  if(!window.NICA_MATCH_CENTRE){
    app.innerHTML=`<div class="card empty"><b>Match centre could not load.</b><br>Reload the page and try again.</div>`;
    return;
  }
  app.innerHTML=window.NICA_MATCH_CENTRE.render(context);
}

function matchStatusLabel(m,resultText,event){
  const status=String(m?.status||m?.audit?.status||"").toLowerCase();
  if(resultText||status==="completed"||status==="result"||m?.result_final===true||m?.result||m?.winner||m?.completed_at)return "RESULT";
  if(m?.match_suspended===true||status==="suspended")return "MATCH SUSPENDED";
  if(m?.rain_interruption===true||status==="rain"||status==="rain interruption")return "RAIN INTERRUPTION";
  if(status==="abandoned")return "ABANDONED";
  if(status==="no result"||status==="no-result")return "NO RESULT";
  if(event?.type==="innings_break")return "INNINGS BREAK";
  if(event?.type==="toss"||status==="toss completed"||status==="toss_completed")return "TOSS COMPLETED";
  if(status==="upcoming")return "UPCOMING";
  return "LIVE";
}

function deliveryIndex(ds,elapsed){
 if(!ds.length)return 0;
 let t=0;
 for(let i=0;i<ds.length;i++){
   const prev=i?ds[i-1]:null;
  const overBreak=prev && legalBall(prev) && legalCountBefore(ds,i)%6===0 ? OVER_BREAK_SECONDS:0;
  const dur=BALL_DELAY_SECONDS+overBreak;
   if(elapsed<t+dur)return i;
   t+=dur;
 }
 return ds.length;
}
function formatCountdown(seconds){
 const s=Math.max(0,Math.ceil(Number(seconds||0)));
 const m=Math.floor(s/60),r=s%60;
 return `${String(m).padStart(2,"0")}:${String(r).padStart(2,"0")}`;
}
function eventLabel(event){
 if(event.type==="toss")return `Toss result confirmed · First ball in ${formatCountdown(event.remaining)}`;
 if(event.type==="innings_break")return `Innings break · Second innings in ${formatCountdown(event.remaining)}`;
 if(event.type==="over_break")return `Over break · Next ball in ${formatCountdown(event.remaining)}`;
 if(event.type==="tea")return `Tea break · Play resumes in ${formatCountdown(event.remaining)}`;
 if(event.type==="drinks")return `Drinks break · Play resumes in ${formatCountdown(event.remaining)}`;
 if(event.type==="rain")return "Rain suspension";
 if(event.type==="suspend")return "Match suspended";
 if(event.type==="draw")return "Match drawn";
 return "Match in progress";
}
function testSessionForDelivery(ds,index,m){
  if(careerFormat(m?.format)!=="Test")return null;

  const rules=m.rules||{};
  const schedule=rules.test_session_schedule||m.test_session_schedule;
  if(!schedule)return null;

  const d=ds[index];
  const innings=Number(d?.innings||1);

  let legal=0;
  for(let i=0;i<index;i++){
    if(Number(ds[i]?.innings||1)===innings&&legalBall(ds[i]))legal++;
  }

  return {
    day:Math.floor(legal/Math.max(1,Number(schedule.overs_per_day||80)))+1,
    legal
  };
}

function getReplayState(ds,elapsed,m){
  elapsed=Math.max(0,Number(elapsed)||0);
  let time=0;

  if(m.toss_winner){
    if(elapsed<TOSS_BREAK_SECONDS){
      return {
        idx:0,
        event:{
          type:"toss",
          remaining:TOSS_BREAK_SECONDS-elapsed
        }
      };
    }
    time=TOSS_BREAK_SECONDS;
  }

  let previousInnings=null;
  let legalInCurrentOver=0;
  let overBreakPending=false;
  let testDay=1;
  let dayLegal=0;
  let sessionStage=0;

  const isTest=careerFormat(m?.format)==="Test";
  const rules=m.rules||{};

  const testSchedule={
    firstSessionOvers:Number(rules.test_first_session_overs||30),
    secondSessionOvers:Number(rules.test_second_session_overs||30),
    finalSessionOvers:Number(rules.test_final_session_overs||25),
    drinksSeconds:Number(rules.test_drinks_break_seconds||900),
    teaSeconds:Number(rules.test_tea_break_seconds||900),
    dayBreakSeconds:Number(rules.test_day_break_seconds||15*60*60)
  };

  for(let i=0;i<ds.length;i++){
    const d=ds[i];
    const innings=Number(d.innings||1);

    if(previousInnings!==null&&innings!==previousInnings){
      if(elapsed<time+INNINGS_BREAK_SECONDS){
        return {
          idx:i,
          event:{
            type:"innings_break",
            remaining:time+INNINGS_BREAK_SECONDS-elapsed
          }
        };
      }
      time+=INNINGS_BREAK_SECONDS;
      legalInCurrentOver=0;
      overBreakPending=false;
      dayLegal=0;
      sessionStage=0;
    }

    if(overBreakPending){
      if(elapsed<time+OVER_BREAK_SECONDS){
        return {idx:i,event:null};
      }
      time+=OVER_BREAK_SECONDS;
      overBreakPending=false;
    }

    /*
      Test-session simulation:
      30 overs -> 15 min drinks -> 30 overs -> 15 min tea
      -> 25 overs -> stumps -> next day starts automatically.
      These are NICA simulation settings, not claimed as ICC timing rules.
    */
    if(isTest&&legalBall(d)){
      const sessionLimit=
        sessionStage===0
          ?testSchedule.firstSessionOvers*6
          :sessionStage===1
            ?testSchedule.secondSessionOvers*6
            :testSchedule.finalSessionOvers*6;

      if(dayLegal>=sessionLimit){
        let breakSeconds=0;

        if(sessionStage===0){
          breakSeconds=testSchedule.drinksSeconds;
        }else if(sessionStage===1){
          breakSeconds=testSchedule.teaSeconds;
        }else{
          breakSeconds=testSchedule.dayBreakSeconds;
          testDay++;
        }

        if(elapsed<time+breakSeconds){
          return {
            idx:i,
            event:null
          };
        }

        time+=breakSeconds;

        if(sessionStage===0){
          sessionStage=1;
        }else if(sessionStage===1){
          sessionStage=2;
        }else{
          sessionStage=0;
          dayLegal=0;
        }
      }
    }

    if(elapsed<time+BALL_DELAY_SECONDS){
      return {idx:i,event:null};
    }

    time+=BALL_DELAY_SECONDS;

    if(legalBall(d)){
      legalInCurrentOver++;
      if(legalInCurrentOver===6){
        legalInCurrentOver=0;
        overBreakPending=true;
      }

      if(isTest)dayLegal++;
    }

    previousInnings=innings;
  }

  return {idx:ds.length,event:null};
}

function legalCountBefore(ds,i){return ds.slice(0,i).filter(legalBall).length}
function normalizedExtraType(d){
  const parts=d?.extras&&typeof d.extras==="object"?d.extras:null;
  const explicit=String(d?.extra_type||d?.extras_type||"")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g,"-");
  if(explicit)return explicit;
  if(parts){
    if(Number(parts.wides||0)>0)return "wide";
    if(Number(parts.no_balls||parts.noballs||0)>0)return "no-ball";
    if(Number(parts.byes||0)>0)return "bye";
    if(Number(parts.legbyes||parts.leg_byes||0)>0)return "leg-bye";
    if(Number(parts.penalty||parts.penalty_runs||0)>0)return "penalty";
  }
  return "";
}
function isWide(d){return normalizedExtraType(d)==="wide"}
function isNoBall(d){return normalizedExtraType(d)==="no-ball"||normalizedExtraType(d)==="noball"}
function inferredLegalBall(d){return !isWide(d)&&!isNoBall(d)}
function legalBall(d){
  if(typeof d?.legal_delivery==="boolean")return d.legal_delivery;
  if(typeof d?.legal==="boolean")return d.legal;
  return inferredLegalBall(d);
}
function batterBall(d){return legalBall(d)}
function completedRunsForStrike(d){
  if(d?.runs_completed!==undefined)return Math.max(0,Number(d.runs_completed)||0);
  if(d?.completed_runs!==undefined)return Math.max(0,Number(d.completed_runs)||0);
  const batterRuns=Number(d?.runs_off_bat??d?.runs??0);
  const total=Number(d?.total_runs??(batterRuns+Number(d?.extra_runs||0)));
  if(isWide(d)||isNoBall(d))return Math.max(0,total-1);
  const type=normalizedExtraType(d);
  if(type==="bye"||type==="leg-bye")return Math.max(0,Number(d?.extra_runs||0));
  if(type==="penalty")return 0;
  return batterRuns;
}
function scoreAfter(d){
  const value=d?.score_after;
  const out={runs:null,wickets:null};
  if(typeof value==="number"){
    if(Number.isFinite(value))out.runs=value;
    return out;
  }
  if(value&&typeof value==="object"){
    if(value.runs!==undefined||value.total_runs!==undefined){
      const runs=Number(value.runs??value.total_runs);
      if(Number.isFinite(runs))out.runs=runs;
    }
    if(value.wickets!==undefined){
      const wickets=Number(value.wickets);
      if(Number.isFinite(wickets))out.wickets=wickets;
    }
    return out;
  }
  const match=String(value||"").match(/^(\d+)(?:\/(\d+))?/);
  if(match){
    out.runs=Number(match[1]);
    if(match[2]!==undefined)out.wickets=Number(match[2]);
  }
  return out;
}
function strikeSwapForDelivery(d){
  const after=String(d?.striker_end_after||d?.striker_end||"").trim().toLowerCase().replace(/[\s_-]+/g,"");
  if(after==="bowlerend"||after==="nonstrikerend")return true;
  if(after==="strikerend"||after==="batterend")return false;
  return completedRunsForStrike(d)%2===1;
}
function bowlerRunsForDelivery(d){
  const batterRuns=Number(d?.runs_off_bat??d?.runs??0);
  const parts=d?.extras&&typeof d.extras==="object"?d.extras:null;
  const extras=deliveryExtrasBreakdown(d).total;
  if(parts){
    const nonBowler=Number(parts.byes||0)+Number(parts.legbyes||parts.leg_byes||0)+Number(parts.penalty||parts.penalty_runs||0);
    return batterRuns+Math.max(0,extras-nonBowler);
  }
  return /^(bye|byes|leg-bye|leg-byes|penalty|penalty-runs)$/.test(normalizedExtraType(d))
    ? batterRuns
    : batterRuns+extras;
}
function deliveryExtrasBreakdown(d){
  const parts=d?.extras&&typeof d.extras==="object"?d.extras:null;
  const partsTotal=parts
    ? Number(parts.byes||0)+Number(parts.wides||0)+Number(parts.legbyes||parts.leg_byes||0)+Number(parts.no_balls||parts.noballs||0)+Number(parts.penalty||parts.penalty_runs||0)
    : 0;
  const explicitExtra=Number(d?.extra_runs||0);
  const total=Math.max(explicitExtra,partsTotal);
  const out={total,wides:0,noBalls:0,byes:0,legByes:0,penalty:0,other:0};
  if(!total)return out;
  if(parts){
    out.wides=Number(parts.wides||0);
    out.noBalls=Number(parts.no_balls||parts.noballs||0);
    out.byes=Number(parts.byes||0);
    out.legByes=Number(parts.legbyes||parts.leg_byes||0);
    out.penalty=Number(parts.penalty||parts.penalty_runs||0);
  }else{
    const type=normalizedExtraType(d);
    if(type==="wide"||type==="wides")out.wides=total;
    else if(type==="no-ball"||type==="noball")out.noBalls=total;
    else if(type==="bye"||type==="byes")out.byes=total;
    else if(type==="leg-bye"||type==="leg-byes")out.legByes=total;
    else if(type==="penalty"||type==="penalty-runs")out.penalty=total;
  }
  out.other=Math.max(0,total-(out.wides+out.noBalls+out.byes+out.legByes+out.penalty));
  return out;
}
function wicketType(d){
  return String(d?.wicket_type||d?.dismissal_type||"")
    .trim().toLowerCase().replace(/[\s_-]+/g,"");
}
function wicketAllowedOnFreeHit(d){
  return ["runout","obstructingthefield","hittheballtwice"].includes(wicketType(d));
}
function wicketCountsForBowler(d){
  return !["runout","retiredhurt","retiredout","obstructingthefield","timedout","hittheballtwice"].includes(wicketType(d));
}
function wicketCountsForTeam(d){
  return wicketType(d)!=="retiredhurt";
}
function isRunOut(d){return wicketType(d)==="runout"}
function dismissalText(d,bowler){
  const type=wicketType(d);
  const fielder=String(d?.fielder||d?.fielders?.[0]?.name||"").trim();
  const keeper=String(d?.keeper||d?.wicketkeeper||d?.fielder||"").trim();
  if(type==="bowled")return `b ${bowler}`;
  if(type==="lbw")return `lbw b ${bowler}`;
  if(type==="caught")return `c ${fielder||"fielder"} b ${bowler}`;
  if(type==="caughtandbowled")return `c & b ${bowler}`;
  if(type==="stumped")return `st ${keeper||"wicketkeeper"} b ${bowler}`;
  if(type==="runout")return `run out (${fielder||"fielder"})`;
  if(type==="retiredhurt")return "retired hurt";
  if(type==="retiredout")return "retired out";
  if(type==="timedout")return "timed out";
  if(type==="obstructingthefield")return "obstructing the field";
  if(type==="hittheballtwice")return "hit the ball twice";
  if(type==="hitwicket")return `hit wicket b ${bowler}`;
  return type?type.replace(/([a-z])([A-Z])/g,"$1 $2").toLowerCase(): "dismissed";
}
function resolveDismissedPlayer(d,striker,nonStriker){
  const explicit=String(d?.dismissed_player||d?.run_out_batter||"").trim();
  if(explicit)return explicit;
  if(!isRunOut(d))return striker;
  const end=String(d?.dismissed_end||d?.run_out_end||d?.wicket_end||"")
    .trim().toLowerCase().replace(/[\s_-]+/g,"");
  if(["striker","batter","batting"].includes(end))return striker;
  if(["nonstriker","nonbatter"].includes(end))return nonStriker;
  return "";
}
function validateDeliveryFeed(deliveries){
  deliveries.forEach((d,index)=>{
    const label=`Delivery ${index+1}`;
    if(typeof d?.legal_delivery==="boolean"&&d.legal_delivery!==inferredLegalBall(d)){
      throw new Error(`${label}: legal_delivery conflicts with the delivery's extra type.`);
    }
    if(Number(d?.extra_runs||0)>0&&!normalizedExtraType(d)&&!(d?.extras&&typeof d.extras==="object")){
      throw new Error(`${label}: extra_runs requires extra_type or an extras breakdown.`);
    }
    if(Number(d?.wicket||0)>0&&isRunOut(d)&&
       !String(d?.dismissed_player||d?.run_out_batter||d?.dismissed_end||d?.run_out_end||d?.wicket_end||"").trim()){
      throw new Error(`${label}: a run-out requires dismissed_player or dismissed_end.`);
    }
  });
}


function inningsLimitOvers(m){
  const format=careerFormat(m?.format);
  if(format==="T20")return 20;
  if(format==="ODI")return 50;
  return null;
}
function deliveryIsFreeHit(freeHitPending){
  return Boolean(freeHitPending);
}
function calcMatch(ds,m,forcedInnings=null){
  const inningsNos=[...new Set(ds.map(d=>Number(d.innings||1)))].sort((a,b)=>a-b);
  const inn=forcedInnings||(inningsNos.length?inningsNos[inningsNos.length-1]:1);
  const current=ds.filter(d=>Number(d.innings||1)===inn);
  const inningsOrder=deriveInningsOrder(m);
  const battingTeam=current[0]?.batsman_team||current[0]?.batting_team||
    (inn===1?inningsOrder.first:inn===2?inningsOrder.second:(inn%2===1?inningsOrder.first:inningsOrder.second));

  let runs=0,wickets=0,legal=0;
  const bat={},bowl={};
  let partnershipRuns=0,partnershipBalls=0;
  let overRuns={};
  const extrasSummary={total:0,wides:0,noBalls:0,byes:0,legByes:0,penalty:0,other:0};
  const fallOfWickets=[];
  const partnerships=[];
  const dataErrors=[];

  // Build batting order once. Per-delivery batter fields never control strike.
  const suppliedXI=m.playing_xi?.[battingTeam]||
    DATA.squads?.[battingTeam]?.filter(x=>x.playing_xi).map(x=>x.name)||[];
  const feedOrder=[];
  if(suppliedXI.length<2){
    for(const d of current){
      for(const raw of [d.batsman,d.striker,d.non_striker]){
        const name=String(raw||"").trim();
        if(name&&!feedOrder.includes(name))feedOrder.push(name);
      }
    }
  }
  const battingOrder=[...(suppliedXI.length>=2?suppliedXI:feedOrder)];
  let striker=battingOrder[0]||"";
  let non=battingOrder[1]||"";
  let nextBatterIndex=2;
  let freeHitPending=false;
  const retiredHurt=new Set();

  const ensureBatter=name=>{
    if(name&&!bat[name])bat[name]={name,runs:0,balls:0,fours:0,sixes:0,out:false,seen:false,dismissal:""};
    return name?bat[name]:null;
  };
  const takeNextBatter=()=>{
    while(nextBatterIndex<battingOrder.length){
      const candidate=battingOrder[nextBatterIndex++];
      if(candidate&&candidate!==striker&&candidate!==non&&!bat[candidate]?.out)return candidate;
    }
    return "";
  };
  ensureBatter(striker);ensureBatter(non);

  for(let deliveryIndex=0;deliveryIndex<current.length;deliveryIndex++){
    const d=current[deliveryIndex];
    const bats=String(d.batsman||d.striker||striker).trim()||striker;
    const nonStrikerAtStart=String(d.non_striker||non).trim()||non;
    if(retiredHurt.has(bats)&&bats!==striker&&bats!==non){
      striker=bats;
      non=nonStrikerAtStart||non;
    }
    ensureBatter(bats);ensureBatter(nonStrikerAtStart);
    if(bat[bats])bat[bats].seen=true;
    if(bat[nonStrikerAtStart])bat[nonStrikerAtStart].seen=true;

    const isLegal=
      typeof d.legal_delivery==="boolean"
        ?d.legal_delivery
        :legalBall(d);
    const countsAsBallFaced=
      typeof d.counts_as_ball_faced==="boolean"
        ?d.counts_as_ball_faced
        :batterBall(d);
    const batterRuns=Number(d.runs_off_bat??d.runs??0);
    const extras=deliveryExtrasBreakdown(d).total;
    const total=Number(d.total_runs??(batterRuns+extras));
    const after=scoreAfter(d);
    const freeHit=deliveryIsFreeHit(freeHitPending);
    const wicketSignalled=Number(d.wicket||0)>0;
    const dismissed=resolveDismissedPlayer(d,bats,nonStrikerAtStart);
    const runOutHasIdentity=!isRunOut(d)||Boolean(dismissed);
    const validWicket=wicketSignalled&&runOutHasIdentity&&(!freeHit||wicketAllowedOnFreeHit(d));
    const teamWicket=validWicket&&wicketCountsForTeam(d);
    const overEnds=isLegal&&((legal+1)%6===0);

    if(wicketSignalled&&!runOutHasIdentity){
      dataErrors.push(`Delivery ${deliveryIndex+1}: run-out missing dismissed_player/dismissed_end`);
    }

    const ex=deliveryExtrasBreakdown(d);
    extrasSummary.total+=ex.total;extrasSummary.wides+=ex.wides;extrasSummary.noBalls+=ex.noBalls;
    extrasSummary.byes+=ex.byes;extrasSummary.legByes+=ex.legByes;extrasSummary.penalty+=ex.penalty;extrasSummary.other+=ex.other;
    if(after.runs!==null)runs=after.runs;
    else runs+=total;
    partnershipRuns+=total;
    if(isLegal){legal++;partnershipBalls++;}
    if(bat[bats]){
      bat[bats].runs+=batterRuns;
      if(batterRuns===4)bat[bats].fours++;
      if(batterRuns===6)bat[bats].sixes++;
      if(countsAsBallFaced)bat[bats].balls++;
    }

    const bowler=String(d.bowler||"").trim();
    if(bowler){
      if(!bowl[bowler])bowl[bowler]={name:bowler,legal:0,runs:0,wickets:0,maidens:0,dots:0};
      const bowlerConceded=bowlerRunsForDelivery(d);
      bowl[bowler].runs+=bowlerConceded;
      overRuns[bowler]=(overRuns[bowler]||0)+bowlerConceded;
      if(isLegal&&total===0)bowl[bowler].dots++;
      if(overEnds&&(overRuns[bowler]||0)===0)bowl[bowler].maidens++;
      if(isLegal)bowl[bowler].legal++;
      if(validWicket&&wicketCountsForBowler(d))bowl[bowler].wickets+=Number(d.wicket||1);
    }

    if(overEnds)overRuns={};
    if(after.wickets!==null)wickets=after.wickets;
    else if(teamWicket)wickets+=Number(d.wicket||1);
    if(validWicket){
      const over=isLegal?`${Math.floor((legal-1)/6)}.${((legal-1)%6)+1}`:`${Math.floor(legal/6)}.${(legal%6)+1}`;
      const dismissal=dismissalText(d,String(d.bowler||"").trim());
      if(teamWicket)fallOfWickets.push({wicket:wickets,score:runs,batter:dismissed||bats,over});
      ensureBatter(dismissed);
      bat[dismissed].out=teamWicket;
      bat[dismissed].seen=true;
      bat[dismissed].dismissal=dismissal;
      bat[dismissed].dismissal_over=over;
      partnerships.push({
        batter1:striker,
        batter2:non,
        runs:partnershipRuns,
        balls:partnershipBalls,
        run_rate:partnershipBalls?(partnershipRuns/(partnershipBalls/6)).toFixed(2):"0.00"
      });

      // Resolve completed runs from start-of-ball ends, replace the known
      // dismissed batter, then apply the over-end swap last.
      const swap=strikeSwapForDelivery(d);
      let nextStriker=swap?nonStrikerAtStart:bats;
      let nextNon=swap?bats:nonStrikerAtStart;
      const needsReplacement=teamWicket?wickets<10:true;
      const incoming=needsReplacement?takeNextBatter(): "";
      if(incoming){
        ensureBatter(incoming);
        if(dismissed===nextStriker)nextStriker=incoming;
        else if(dismissed===nextNon)nextNon=incoming;
      }
      if(overEnds)[nextStriker,nextNon]=[nextNon,nextStriker];
      if(wicketType(d)==="retiredhurt"){
        retiredHurt.add(dismissed);
        bat[dismissed].out=false;
        bat[dismissed].retired_hurt=true;
      }
      striker=nextStriker;non=nextNon;
      partnershipRuns=0;partnershipBalls=0;
    }else{
      if(strikeSwapForDelivery(d))[striker,non]=[non,striker];
      if(overEnds)[striker,non]=[non,striker];
    }

    // A no-ball creates a free hit. If the attempted free-hit delivery is
    // itself illegal (wide/no-ball), the entitlement carries forward.
    if(isNoBall(d))freeHitPending=true;
    else if(freeHit&&!isLegal)freeHitPending=true;
    else freeHitPending=false;
  }

  const s=bat[striker]||null,n=bat[non]||null,last=current[current.length-1];
  if(striker&&non){
    partnerships.push({
      batter1:striker,
      batter2:non,
      runs:partnershipRuns,
      balls:partnershipBalls,
      run_rate:partnershipBalls?(partnershipRuns/(partnershipBalls/6)).toFixed(2):"0.00",
      current:true
    });
  }
  const bw=bowl[last?.bowler]||{name:last?.bowler||"",legal:0,runs:0,wickets:0,maidens:0,dots:0};
  bw.overs=`${Math.floor(bw.legal/6)}.${bw.legal%6}`;
  const maxOvers=inningsLimitOvers(m);
  const reachedOverLimit=maxOvers!==null&&legal>=maxOvers*6;
  const inningsEndFlag=current.length>0&&Number(current[current.length-1]?.innings_end||0)===1;
  const allOut=wickets>=10;
  const complete=Boolean(reachedOverLimit||inningsEndFlag||allOut);
  return {team_a:st(m.team_a),team_b:st(m.team_b),team:battingTeam,innings:inn,
    runs,wickets,overs:`${Math.floor(legal/6)}.${legal%6}`,legalBalls:legal,
    crr:legal?(runs/(legal/6)).toFixed(2):"0.00",striker:s,nonStriker:n,
    partnership:{runs:partnershipRuns,balls:partnershipBalls},
    partnerships,bowler:bw,
    status:complete?"Innings complete":"Live",bat,bowl,playingXI:battingOrder,maxOvers,allOut,dataErrors,extras:extrasSummary,fallOfWickets};
}

function computedBallLabel(ds,index){
  const d=ds[index];
  const innings=Number(d?.innings||1);

  let legalBefore=0;
  for(let i=0;i<index;i++){
    if(Number(ds[i]?.innings||1)===innings&&legalBall(ds[i]))legalBefore++;
  }

  const calculatedLabel=`${Math.floor(legalBefore/6)}.${(legalBefore%6)+1}`;
  return d.ball_label||calculatedLabel;
}

function ballChip(d){
 const batterRuns=Number(d.runs_off_bat??d.runs??0);
 const val=d.wicket
   ?"W"
   :d.extra_type
     ?String(d.extra_type).toUpperCase()+(d.extra_runs?` ${d.extra_runs}`:"")
     :String(d.total_runs??batterRuns);
 let cls=d.wicket?"wicket":batterRuns===6?"six":batterRuns===4?"four":d.extra_type?"extra":"";
 return `<span class="ball ${cls}" title="${esc(d.commentary||"")}">${esc(val)}</span>`;
}
function commentaryHTML(d,newcomers=[],format="",displayBall=""){
  const r=Number(d.runs_off_bat??d.runs??0);
  const ex=Number(d.extra_runs??0);
  const headline=d.wicket
    ?"WICKET"
    :r===6
      ?"SIX"
      :r===4
        ?"FOUR"
        :(d.extra_type||"").toUpperCase()||`${r} RUN`;

  const tags=[
    d.shot?`Shot: ${d.shot}`:"",
    d.shot_direction?`Direction: ${d.shot_direction}`:"",
    d.length?`Length: ${d.length}`:"",
    d.line?`Line: ${d.line}`:""
  ].filter(Boolean);

  let body=d.commentary;

  if(!body){
    if(d.wicket){
      const wt=String(d.wicket_type||d.dismissal_type||"").toLowerCase();
      const victim=d.dismissed_player||d.batsman||"Batter";
      if(/catch|caught/.test(wt))body=`WICKET! ${victim} is caught by ${d.fielder||"the fielder"}.`;
      else if(/stump/.test(wt))body=`WICKET! ${victim} is stumped by ${d.keeper||d.fielder||"the wicketkeeper"}.`;
      else if(/run.?out/.test(wt))body=`WICKET! ${victim} is run out by ${d.fielder||"the fielder"}.`;
      else if(/bowled/.test(wt))body=`WICKET! ${victim} is bowled by ${d.bowler||"the bowler"}.`;
      else body=`WICKET! ${victim} is dismissed${d.fielder?` by ${d.fielder}`:""}.`;
    }else if(r===6)body=`${d.batsman} gets under it and sends the ball over the boundary for six.`;
    else if(r===4)body=`${d.batsman} finds the gap and the ball races away for four.`;
    else if(ex)body=`${d.batsman} faces a ${String(d.extra_type).toLowerCase()} and ${r?`takes ${r} run${r>1?"s":""}.`:"the extra is added."}`;
    else if(r===0)body=`Good delivery. ${d.batsman} plays it safely into the field.`;
    else body=`${d.batsman} plays the shot and completes ${r} run${r>1?"s":""}.`;
  }

  const career=newcomers.map(name=>{
    const p=DATA.players_format.find(
      x=>x.name===name&&careerFormat(x.format)===careerFormat(format)
    );
    if(!p)return `${name} career record unavailable.`;
    return `${name} career: ${p.runs} runs, ${p.average} average, ${p.strike_rate} SR, ${p.hundreds} hundreds, ${p.fifty_plus} scores of 50+.`;
  }).join(" ");

  const milestone=[];
  if(d.batter_50||d.fifty||d.fifty_plus_milestone)milestone.push("50");
  if(d.batter_100||d.hundred||d.hundred_milestone)milestone.push("100");
  if(d.bowler_5_wickets||d.five_wicket_haul||d.five_wickets)milestone.push("5 WICKET HAUL");

  const milestoneText=milestone.length
    ? `<strong class="milestone">${esc(milestone.join(" · "))}</strong>`
    : "";

  const text=milestoneText||esc(body);

  return `<div class="commentary ${milestone.length?"milestone-commentary":""}" style="${milestone.length?"font-weight:700;":""}">
    <div class="commentary-head">
      <span>${esc(displayBall||d.display_ball||`${d.over??""}.${d.ball??""}`)}</span>
      <span class="pill ${d.wicket?"live-pill":""}">${esc(headline)}</span>
      <span>${esc(d.batsman||"")}</span>
    </div>
    <div class="commentary-body">${text}${career?` ${esc(career)}`:""}</div>
    ${tags.length?`<div class="shot-tags">${tags.map(x=>`<span class="tag">${esc(x)}</span>`).join("")}</div>`:""}
  </div>`;
}
function battingCard(state,m){
  const team=state.team;
  const xi=m.playing_xi?.[team]||DATA.squads?.[team]?.filter(x=>x.playing_xi).map(x=>x.name)||[];
  const names=[...new Set([...xi,...Object.keys(state.bat)])];
  const rows=names.map(name=>{
    const x=state.bat[name];
    if(!x)return `<tr class="yet-row"><td><span class="player-name">${esc(name)}</span><small>yet to bat</small></td><td colspan="5">—</td></tr>`;
    const isStriker=name===state.striker?.name;
    const status=x.out?"out":(x.seen||x.balls>0?"not out":"yet to bat");
    return `<tr><td><span class="player-name">${isStriker?"● ":""}${esc(name)}${isStriker&&!x.out?" *":""}</span><small>${status}</small></td><td class="num strong">${x.runs}</td><td class="num">${x.balls}</td><td class="num">${x.fours}</td><td class="num">${x.sixes}</td><td class="num">${x.balls?(x.runs/x.balls*100).toFixed(2):"0.00"}</td></tr>`;
  }).join("");
  return `<div class="score-table-scroll"><table class="espn-score-table"><thead><tr><th>Batting</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function bowlingCard(state){
  const rows=Object.values(state.bowl).map(x=>`<tr><td><span class="player-name">${esc(x.name)}</span></td><td class="num">${Math.floor(x.legal/6)}.${x.legal%6}</td><td class="num">${x.maidens||0}</td><td class="num">${x.runs}</td><td class="num strong">${x.wickets}</td><td class="num">${x.legal?(x.runs/(x.legal/6)).toFixed(2):"0.00"}</td><td class="num">${x.dots||0}</td></tr>`).join("");
  return `<div class="score-table-scroll"><table class="espn-score-table"><thead><tr><th>Bowling</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th><th>0s</th></tr></thead><tbody>${rows||`<tr><td colspan="7" class="empty-cell">No bowling figures yet.</td></tr>`}</tbody></table></div>`;
}
function extrasLine(state){
  const e=state.extras||{};
  const parts=[["b",e.byes],["lb",e.legByes],["w",e.wides],["nb",e.noBalls],["p",e.penalty],["other",e.other]].filter(([,v])=>Number(v)>0);
  return `<div class="innings-summary-row extras-line"><b>Extras</b><span>${Number(e.total||0)}${parts.length?` <small>(${parts.map(([k,v])=>`${k} ${v}`).join(", ")})</small>`:""}</span></div>`;
}
function fallOfWicketsLine(state){
  const list=state.fallOfWickets||[];
  if(!list.length)return "";
  return `<div class="fow-block"><b>Fall of wickets</b><div class="fow-list">${list.map(f=>`<span><strong>${f.wicket}-${f.score}</strong> ${esc(f.batter)} <small>${f.over} ov</small></span>`).join("")}</div></div>`;
}
function allInningsCards(ds,m){
  const count=careerFormat(m.format)==="Test"?4:2;
  return Array.from({length:count},(_,index)=>{
    const innings=index+1;
    const inningsData=ds.filter(d=>Number(d.innings||1)===innings);
    const state=calcMatch(inningsData,m,innings);
    const battingTeam=state.team;
    const bowlingTeam=battingTeam===st(m.team_a)?st(m.team_b):st(m.team_a);
    if(!inningsData.length)return `<section class="espn-panel innings-panel is-pending"><div class="innings-heading"><div><span>Innings ${innings}</span><h2>${esc(battingTeam)}</h2></div><b>Yet to bat</b></div></section>`;
    return `<section class="espn-panel innings-panel">
      <div class="innings-heading"><div><span>Innings ${innings}</span><h2>${esc(battingTeam)}</h2></div><div class="innings-total"><b>${state.runs}/${state.wickets}</b><span>${state.overs} overs</span></div></div>
      ${battingCard(state,m)}
      ${extrasLine(state)}
      <div class="innings-summary-row total-line"><b>Total</b><span>${state.runs}/${state.wickets} <small>(${state.overs} Ov, RR: ${state.crr})</small></span></div>
      ${fallOfWicketsLine(state)}
      <div class="bowling-title">${esc(bowlingTeam)} bowling</div>
      ${bowlingCard(state)}
    </section>`;
  }).join("");
}
function playingXI(m,a,b){
  const ix=m.playing_xi||{},squads=DATA.squads||{};
  const roleFor=(team,n)=>m.squad_roles?.[team]?.[n]||squads[team]?.find(x=>x.name===n)?.role||"Player";
  function box(team){
    let names=ix[team]||squads[team]?.filter(x=>x.playing_xi).map(x=>x.name)||[];
    if(!names.length)names=squads[team]?.slice(0,11).map(x=>x.name)||[];
    return `<div class="lineup-card"><h3>${esc(team)}</h3><ol>${names.slice(0,11).map(n=>`<li><span>${esc(n)}</span><small>${esc(roleFor(team,n))}</small></li>`).join("")}</ol></div>`;
  }
  return `<div class="lineups-grid">${box(a)}${box(b)}</div>`;
}

function calculatedTeamRecords(){
 const base=(DATA.teams||[]).map(t=>({...t,matches:0,wins:0,losses:0,no_results:0,ties:0}));
 const map=Object.fromEntries(base.map(t=>[st(t.short_team||t.team),t]));
 for(const m of (DATA.live_matches||[])){
   if(String(m.status||"").toLowerCase()!=="completed"||m.player_records_enabled!==true)continue;
   const a=st(m.team_a),b=st(m.team_b); if(!map[a]||!map[b])continue;
   const r=deriveCompletedMatchResult(m); map[a].matches++;map[b].matches++;
   if(r.type==="WIN"){map[r.winner].wins++;map[r.loser].losses++;}
   else if(r.type==="NR"){map[a].no_results++;map[b].no_results++;}
   else {map[a].ties=(map[a].ties||0)+1;map[b].ties=(map[b].ties||0)+1;}
 }
 return base.map(t=>({...t,win_percentage:t.matches?Number((t.wins*100/t.matches).toFixed(2)):0}));
}
function teamsPage(){const rows=calculatedTeamRecords().map(t=>`<tr><td><b>${esc(t.short_team)}</b></td><td>${t.matches}</td><td>${t.wins}</td><td>${t.losses}</td><td>${t.no_results}</td><td>${t.win_percentage}%</td></tr>`);app.innerHTML=head("Teams","Shared records update automatically after a match finishes")+table(["Team","Matches","Wins","Losses","NR","Win %"],rows)}
function playersPage(){const rows=mergedCareerRecords().map(p=>`<tr><td>${playerLink(p.name)}</td><td>${p.team}</td><td>${esc(p.role)}</td><td>${fmt(p.runs)}</td><td>${p.average}</td><td>${p.hundreds}</td><td>${p.fifty_plus}</td><td>${p.wickets}</td><td>${p.catches}</td></tr>`);app.innerHTML=head("Players","100-player tournament database")+`<input id="ps" class="input search" placeholder="Search player or team">`+table(["Player","Team","Role","Runs","Avg","100s","50+","Wkts","Catches"],rows);document.getElementById("ps").oninput=e=>{let q=e.target.value.toLowerCase();document.querySelectorAll(".table tbody tr").forEach(r=>r.style.display=r.innerText.toLowerCase().includes(q)?"":"none")}}
function setPublicPlayerFormat(format){selectedPublicPlayerFormat=format;playerPage()}
let selectedPublicPlayerFormat="Test";
function formatStatsForPlayer(player,format){
 if(player?.manual_formats?.includes(format))return player.records?.[format]||emptyManagedStats();
 const legacyFormat=format==="T20I"?"T20":format;
 const legacy=(DATA.players_format||[]).find(row=>row.name===player?.name&&careerFormat(row.format)===legacyFormat);
 if(!legacy)return player?.records?.[format]||emptyManagedStats();
 return {
   ...emptyManagedStats(),
   matches:Number(legacy.matches||0),innings:Number(legacy.innings||0),not_outs:Number(legacy.not_outs||0),runs:Number(legacy.runs||0),
   highest_score:Number.parseInt(legacy.high_score??legacy.highest_score??0,10)||0,
   batting_average:Number(legacy.average||legacy.batting_average||0),strike_rate:Number(legacy.strike_rate||0),
   hundreds:Number(legacy.hundreds||0),fifties:Number(legacy.fifties??legacy.fifty_plus??0),fours:Number(legacy.fours||0),sixes:Number(legacy.sixes||0),
   bowling_matches:Number(legacy.bowling_matches||legacy.matches||0),bowling_innings:Number(legacy.bowling_innings||0),wickets:Number(legacy.wickets||0),
   best_bowling:legacy.best_bowling||"—",bowling_average:Number(legacy.bowling_average||0),
   economy_rate:Number(legacy.economy||legacy.economy_rate||0),bowling_strike_rate:Number(legacy.bowling_strike_rate||0),
   catches:Number(legacy.catches||0),stumpings:Number(legacy.stumpings||0),run_outs:Number(legacy.runouts??legacy.run_outs??0)
 };
}
function playerPage(){
 const p=mergedCareerRecords().find(x=>x.name===currentPlayer);
 if(!p)return playersPage();
 const managed=MANAGED_PLAYERS.find(x=>x.name===p.name)||{name:p.name,records:{}};
 const fmtStats=formatStatsForPlayer(managed,selectedPublicPlayerFormat);
 const image=managed?.image?`<img class="player-profile-image" src="${esc(managed.image)}" alt="${esc(p.name)}">`:"";
 app.innerHTML=head(p.name,`${p.team} · ${p.role} · ${managed?.country||"India"}`)+image+
 `<div class="grid">
   <div class="card"><h3>Career Runs</h3><div class="big">${fmt(p.runs)}</div></div>
   <div class="card"><h3>Career Average</h3><div class="big">${p.average}</div></div>
   <div class="card"><h3>100s</h3><div class="big">${p.hundreds}</div></div>
   <div class="card"><h3>50+ Scores</h3><div class="big">${p.fifty_plus}</div></div>
 </div>
 <div class="section"><h2>${esc(selectedPublicPlayerFormat)} Records</h2>
 <div class="tabs format-tabs">${["Test","ODI","T20I"].map(format=>`<button class="btn ${format===selectedPublicPlayerFormat?"":"secondary"}" onclick="setPublicPlayerFormat('${format}')">${format}</button>`).join("")}</div>
 ${table(["Statistic","Value"],[
   ["Matches",fmtStats.matches],["Innings",fmtStats.innings],["Runs",fmtStats.runs],["Highest Score",fmtStats.highest_score],
   ["Batting Average",fmtStats.batting_average],["Strike Rate",fmtStats.strike_rate],["Hundreds",fmtStats.hundreds],
   ["Fifties",fmtStats.fifties],["Fours",fmtStats.fours],["Sixes",fmtStats.sixes],
   ["Bowling Matches",fmtStats.bowling_matches],["Bowling Innings",fmtStats.bowling_innings],["Wickets",fmtStats.wickets],["Best Bowling",fmtStats.best_bowling],
   ["Bowling Average",fmtStats.bowling_average],["Economy Rate",fmtStats.economy_rate],["Bowling Strike Rate",fmtStats.bowling_strike_rate],
   ["Five-wicket Hauls",fmtStats.five_wicket_hauls],["Ten-wicket Hauls",fmtStats.ten_wicket_hauls],
   ["Catches",fmtStats.catches],["Stumpings",fmtStats.stumpings],["Run Outs",fmtStats.run_outs]
 ].map(([label,value])=>`<tr><td>${esc(label)}</td><td><b>${esc(value??0)}</b></td></tr>`))}</div>
 <div class="section"><h2>Individual records</h2><div class="record-grid">
   <div class="card">${record("Highest Score",p.highest)}${record("Fours",p.fours)}${record("Sixes",p.sixes)}${record("Wickets",p.wickets)}</div>
   <div class="card">${record("Catches",p.catches)}${record("Stumpings",p.stumpings)}${record("Run-outs",p.runouts)}${record("Matches",p.matches)}</div>
 </div></div>`;
}
function record(a,b){return `<div class="record-item"><span>${a}</span><b>${b}</b></div>`}

function formatPicker(){return `<label class="format-picker">Format <select id="rankingFormat" class="input"><option>T20</option><option>ODI</option><option>Test</option></select></label>`}
function rankingRows(arr){return arr.filter(x=>x.format===rankingFormat).sort((a,b)=>Number(b.rating)-Number(a.rating)||a.player.localeCompare(b.player)).map((x,i)=>`<tr><td>${i+1}</td><td>${playerLink(x.player)}</td><td>${x.short_team}</td><td>${x.format}</td><td>${x.rating}</td></tr>`)}
function updateRankingFormat(){rankingFormat=document.getElementById("rankingFormat").value;render()}
function battingRankings(){const arr=DATA.batting_rankings.filter(x=>x.format===rankingFormat).sort((a,b)=>Number(b.rating)-Number(a.rating)||a.player.localeCompare(b.player));app.innerHTML=head("Batsman Rankings","Format-specific batting rating")+formatPicker()+table(["Rank","Player","Team","Format","Rating"],arr.map((x,i)=>`<tr><td>${i+1}</td><td>${playerLink(x.player)}</td><td>${x.short_team}</td><td>${x.format}</td><td>${x.rating}</td></tr>`));document.getElementById("rankingFormat").value=rankingFormat;document.getElementById("rankingFormat").onchange=updateRankingFormat}
function bowlingRankings(){const arr=DATA.bowling_rankings.filter(x=>x.format===rankingFormat);app.innerHTML=head("Bowling Rankings","Format-specific bowling rating")+formatPicker()+table(["Rank","Player","Team","Format","Rating"],rankingRows(arr));document.getElementById("rankingFormat").value=rankingFormat;document.getElementById("rankingFormat").onchange=updateRankingFormat}
function allRoundRankings(){const arr=DATA.ratings.filter(x=>x.format===rankingFormat).map(x=>({...x,overall:(Number(x.batting_rating)+Number(x.bowling_rating))/2})).sort((a,b)=>b.overall-a.overall||a.player.localeCompare(b.player));app.innerHTML=head("All-Rounder Rankings","Combined batting + bowling rating")+formatPicker()+table(["Rank","Player","Team","Format","Overall"],arr.map((x,i)=>`<tr><td>${i+1}</td><td>${playerLink(x.player)}</td><td>${x.short_team}</td><td>${x.format}</td><td>${x.overall.toFixed(1)}</td></tr>`));document.getElementById("rankingFormat").value=rankingFormat;document.getElementById("rankingFormat").onchange=updateRankingFormat}
function setPublicRankingFormat(format){publicRankingFormat=format;publicRankings()}
function setPublicRankingCategory(category){publicRankingCategory=category;publicRankings()}
function publicRankings(){
 const tabs=(items,current,handler)=>`<div class="tabs ranking-tabs">${items.map(([key,label])=>`<button class="btn ${key===current?"":"secondary"}" onclick="${handler}('${key}')">${label}</button>`).join("")}</div>`;
 const tournament=TOURNAMENT_DATA.tournaments.find(t=>t.id===selectedPublicTournamentId);
 const tournamentFormat=tournament?careerFormat(tournament.format):"";
 const publicFormat=publicRankingFormat==="T20I"?"T20":publicRankingFormat;
 const tournamentRows=(tournamentFormat===publicFormat?TOURNAMENT_DATA.rankings
   .filter(row=>row.tournament_id===selectedPublicTournamentId&&row.category===publicRankingCategory)
   .map(row=>({...row,...row.stats,player:row.player})):[]);
 const rows=(tournamentRows.length?tournamentRows:MANAGED_RANKINGS
   .filter(row=>row.format===publicRankingFormat&&row.category===publicRankingCategory))
   .sort((a,b)=>Number(a.position)-Number(b.position));
 const categoryRows=rows.map((entry,index)=>{
   const stats=publicRankingCategory==="batting"
     ? `${fmt(entry.runs)} runs · Avg ${entry.average} · SR ${entry.strike_rate}`
     : publicRankingCategory==="bowling"
       ? `${fmt(entry.wickets)} wkts · Avg ${entry.bowling_average} · Econ ${entry.economy_rate}`
       : `Runs ${fmt(entry.runs)} · Bat Avg ${entry.batting_average} · Bowl Avg ${entry.bowling_average} · ${fmt(entry.wickets)} wkts`;
   return `<tr><td><b>${entry.position||index+1}</b></td><td>${playerLink(entry.player?.name||"")}</td><td>${fmt(entry.rating_points)}</td><td>${fmt(entry.matches||0)}</td><td>${esc(stats)}</td></tr>`;
 });
 const hasRankings=rows.length>0||MANAGED_RANKINGS.length>0;
 const latest=MANAGED_RANKINGS.map(row=>row.updated_at).filter(Boolean).sort().at(-1);
 app.innerHTML=head("Player Rankings",latest?`Latest update: ${new Date(latest).toLocaleDateString()}`:"Format-wise player rankings")+
   tabs([["Test","TEST"],["ODI","ODI"],["T20I","T20I"]],publicRankingFormat,"setPublicRankingFormat")+
   tabs([["batting","BATTING"],["bowling","BOWLING"],["all-rounder","ALL-ROUNDERS"]],publicRankingCategory,"setPublicRankingCategory")+
   (hasRankings?table(["Rank","Player","Rating","Matches","Main Statistics"],categoryRows):
     `<div class="notice">No format-wise rankings have been published yet. Existing lists remain available below.</div>
      <div class="tabs"><button class="btn" onclick="navigate('batRankings')">Legacy batting rankings</button><button class="btn secondary" onclick="navigate('bowlRankings')">Legacy bowling rankings</button><button class="btn secondary" onclick="navigate('allRoundRankings')">Legacy all-round rankings</button></div>`);
}
function recordFormatPicker(){return `<label class="format-picker">Format <select id="recordFormat" class="input"><option>T20</option><option>ODI</option><option>Test</option></select></label>`}
function updateRecordFormat(){recordFormat=document.getElementById("recordFormat").value;render()}
function leader(field,title){const valueFor=x=>field==="fifty_plus"?Number(x.fifty_plus??(Number(x.fifties||0)+Number(x.hundreds||0))):Number(x[field]||0),arr=DATA.players_format.filter(x=>careerFormat(x.format)===recordFormat).sort((a,b)=>valueFor(b)-valueFor(a)||a.name.localeCompare(b.name));app.innerHTML=head(title,"Format-specific leaderboard")+recordFormatPicker()+table(["Rank","Player","Team","Format",title.replace("Most ","")],arr.map((x,i)=>`<tr><td>${i+1}</td><td>${playerLink(x.name)}</td><td>${x.short_team}</td><td>${x.format}</td><td>${valueFor(x)}</td></tr>`));document.getElementById("recordFormat").value=recordFormat;document.getElementById("recordFormat").onchange=updateRecordFormat}
function careerRecords(){
 const records=mergedCareerRecords();
 app.innerHTML=head("Career Records","All formats combined · averages, 100s, 50+ scores and career totals")+
 `<input id="careerSearch" class="input search" placeholder="Search player or team">`+
 table(["Rank","Player","Team","Runs","Avg","100s","50+","4s","6s","Wkts"],
   records.map((x,i)=>`<tr><td>${i+1}</td><td>${playerLink(x.name)}</td><td>${esc(x.team)}</td><td>${fmt(x.runs)}</td><td>${x.average}</td><td>${x.hundreds}</td><td>${x.fifty_plus}</td><td>${x.fours}</td><td>${x.sixes}</td><td>${x.wickets}</td></tr>`));
 document.getElementById("careerSearch").oninput=e=>{
   const q=e.target.value.toLowerCase();
   document.querySelectorAll(".table tbody tr").forEach(r=>r.style.display=r.innerText.toLowerCase().includes(q)?"":"none")
 };
}
function catchesPage(){app.innerHTML=head("Most Catches","Fielding leaderboard");app.innerHTML+=table(["Rank","Player","Team","Catches","Stumpings","Run-outs"],DATA.catches.map(x=>`<tr><td>${x.catch_rank}</td><td>${playerLink(x.player)}</td><td>${x.short_team}</td><td>${x.total_catches}</td><td>${x.total_stumpings}</td><td>${x.total_runouts}</td></tr>`))}
function deriveCompletedMatchResult(m){
  const ds=Array.isArray(m?.deliveries)?m.deliveries:[];
  const teams=[st(m?.team_a),st(m?.team_b)];
  const format=careerFormat(m?.format);

  if(!ds.length)return {type:"NR",winner:"",loser:"",text:"No Result"};

  const innings={};
  const freeHitPending={};
  for(const d of ds){
    const n=Number(d?.innings||1);
    if(!innings[n])innings[n]={runs:0,wickets:0};
    const batterRuns=Number(d?.runs_off_bat??d?.runs??0);
    const extraRuns=deliveryExtrasBreakdown(d).total;
    const total=Number(d?.total_runs??(batterRuns+extraRuns));
    const after=scoreAfter(d);
    if(after.runs!==null)innings[n].runs=after.runs;
    else innings[n].runs+=total;
    const freeHit=Boolean(freeHitPending[n]);
    const validWicket=Number(d?.wicket||0)>0&&(!freeHit||wicketAllowedOnFreeHit(d));
    if(validWicket&&wicketCountsForTeam(d))innings[n].wickets+=Number(d?.wicket||1);
    const isLegal=typeof d?.legal_delivery==="boolean"?d.legal_delivery:legalBall(d);
    if(isNoBall(d))freeHitPending[n]=true;
    else if(freeHit&&!isLegal)freeHitPending[n]=true;
    else freeHitPending[n]=false;
  }

  const nums=Object.keys(innings).map(Number).sort((a,b)=>a-b);
  if(nums.length<2)return {type:"NR",winner:"",loser:"",text:"No Result"};

  const firstBatTeam=
    st(ds.find(d=>Number(d?.innings||1)===nums[0])?.batsman_team)||
    st(m?.batting_first)||
    teams[0];

  const secondBatTeam=firstBatTeam===teams[0]?teams[1]:teams[0];

  if(format==="Test"&&nums.length>=4){
    const firstTotal=innings[nums[0]].runs+innings[nums[2]].runs;
    const secondTotal=innings[nums[1]].runs+innings[nums[3]].runs;

    if(firstTotal===secondTotal){
      return {type:"TIE",winner:"",loser:"",text:"Match tied"};
    }

    const finalInnings=innings[nums[3]];
    const fourthTarget=firstTotal-innings[nums[1]].runs+1;

    if(finalInnings.runs>=fourthTarget){
      const wicketsRemaining=Math.max(0,10-finalInnings.wickets);
      return {
        type:"WIN",
        winner:secondBatTeam,
        loser:firstBatTeam,
        text:`${secondBatTeam} won by ${wicketsRemaining} wickets`
      };
    }

    return {
      type:"WIN",
      winner:firstBatTeam,
      loser:secondBatTeam,
      text:`${firstBatTeam} won by ${Math.abs(firstTotal-secondTotal)} runs`
    };
  }

  const first=innings[nums[0]].runs;
  const second=innings[nums[1]].runs;

  if(first===second){
    return {type:"TIE",winner:"",loser:"",text:"Match tied"};
  }

  const winner=second>first?secondBatTeam:firstBatTeam;
  const loser=winner===secondBatTeam?firstBatTeam:secondBatTeam;

  if(second>first){
    const wicketsRemaining=Math.max(0,10-innings[nums[1]].wickets);
    return {
      type:"WIN",
      winner,
      loser,
      text:`${winner} won by ${wicketsRemaining} wickets`
    };
  }

  return {
    type:"WIN",
    winner,
    loser,
    text:`${winner} won by ${Math.abs(first-second)} runs`
  };
}


function pointTableData(format){
  const tournament=TOURNAMENT_DATA.tournaments.find(t=>t.id===selectedPublicTournamentId);
  const scoped=tournament&&String(tournament.format||"").toUpperCase().includes(format)
    ?TOURNAMENT_DATA.team_stats.filter(row=>row.tournament_id===tournament.id)
    :[];
  if(scoped.length){
    return scoped.map(row=>({
      team:row.team_id,
      played:Number(row.matches||0),
      wins:Number(row.wins||0),
      losses:Number(row.losses||0),
      ties:Number(row.ties||0),
      nr:Number(row.no_results||0),
      points:Number(row.points||0),
      nrr:Number(row.net_run_rate||0)
    })).sort((a,b)=>b.points-a.points||b.nrr-a.nrr||a.team.localeCompare(b.team));
  }
  const table=Object.fromEntries(
    ["GCET","GLB","ABES","JSS","KCC"].map(team=>[
      team,{team,played:0,wins:0,losses:0,ties:0,nr:0,points:0}
    ])
  );

  const completed=(DATA.live_matches||[]).filter(m=>
    m &&
    String(m.status||"").toLowerCase()==="completed" &&
    careerFormat(m.format)===format &&
    m.player_records_enabled===true
  );

  for(const m of completed){
    const a=st(m.team_a),b=st(m.team_b);
    if(!table[a]||!table[b])continue;

    const result=deriveCompletedMatchResult(m);

    table[a].played++;
    table[b].played++;

    if(result.type==="WIN" && (result.winner===a||result.winner===b)){
      const loser=result.winner===a?b:a;
      table[result.winner].wins++;
      table[result.winner].points+=2;
      table[loser].losses++;
    }else if(result.type==="TIE"){
      table[a].ties++;
      table[b].ties++;
      table[a].points++;
      table[b].points++;
    }else{
      table[a].nr++;
      table[b].nr++;
      table[a].points++;
      table[b].points++;
    }
  }

  return Object.values(table).sort(
    (x,y)=>
      y.points-x.points ||
      y.wins-x.wins ||
      y.ties-x.ties ||
      y.played-x.played ||
      x.team.localeCompare(y.team)
  );
}

function pointTableSection(format){
  const tournament=TOURNAMENT_DATA.tournaments.find(t=>t.id===selectedPublicTournamentId);
  const title=tournament?`${format} · ${tournament.name}`:`${format} Points Table 2026`;
  const rows=pointTableData(format).map((x,i)=>`<tr>
    <td><b>${i+1}</b></td>
    <td><b>${esc(x.team)}</b></td>
    <td>${x.played}</td>
    <td>${x.wins}</td>
    <td>${x.losses}</td>
    <td>${x.ties}</td>
    <td>${x.nr}</td>
    <td><b>${x.points}</b></td>
    <td>${x.played?((x.wins/x.played)*100).toFixed(2):"0.00"}%</td>
  </tr>`).join("");

  return `<div class="section">
    <h2>${esc(title)}</h2>
    ${table(["Pos","Team","P","W","L","T","NR","Pts","Win %"],rows)}
  </div>`;
}


function pointTable(){
  const tournamentOptions=TOURNAMENT_DATA.tournaments.map(t=>`<option value="${esc(t.id)}" ${t.id===selectedPublicTournamentId?"selected":""}>${esc(t.name)}${t.season?` · ${esc(t.season)}`:""}</option>`).join("");
  app.innerHTML=head(
    "Points Table",
    "Only Admin-approved completed matches are included · Win 2 · Tie/No Result 1 · Loss 0"
  )+
  (tournamentOptions?`<div class="format-picker">Tournament <select class="input" onchange="setPublicTournament(this.value)">${tournamentOptions}</select></div>`:"")+
  pointTableSection("T20")+
  pointTableSection("ODI")+
  pointTableSection("Test");
}

function setPublicTournament(id){
  selectedPublicTournamentId=String(id||"");
  pointTable();
}

function records(){app.innerHTML=head("Records","Choose an individual record category")+`<div class="grid">${[
["Career Records","careerRecords"],
["Most Centuries","centuryRecords"],
["Most 50+ Scores","fiftyRecords"],
["Most Sixes","sixRecords"],
["Most Fours","fourRecords"],
["Most Wickets","wicketRecords"],
["Most Catches","catchRecords"],
["Points Table 2026","pointTable"]
].map(x=>`<div class="card"><h3>${x[0]}</h3><button class="btn" onclick="navigate('${x[1]}')">Open</button></div>`).join("")}</div>`}
function headToHead(){const ts=Object.keys(DATA.squads||{});app.innerHTML=head("Head to Head","Opponent records from the supplied starting dataset")+`<div class="tabs">${ts.map(t=>`<button onclick="h2h('${t}')">${t}</button>`).join("")}</div><div id="h2h" class="card empty">Select a team.</div>`}
function h2h(t){const rows=DATA.opponent_records.filter(x=>x.short_team===t||x.team===t).slice(0,50);document.getElementById("h2h").innerHTML=rows.length?table(Object.keys(rows[0]).slice(0,9),rows.map(x=>`<tr>${Object.values(x).slice(0,9).map(v=>`<td>${esc(v)}</td>`).join("")}</tr>`)):"No records found."}
function stats(){app.innerHTML=head("Stats Explorer","Use the menu to move between format rankings, career records and opponent records")+`<div class="grid"><div class="card"><h3>Batting</h3><p>Runs · average · SR · 100s · 50+ · 4s · 6s</p><button class="btn" onclick="navigate('batRankings')">Open</button></div><div class="card"><h3>Bowling</h3><p>Overs · economy · wickets · bowling rating</p><button class="btn" onclick="navigate('bowlRankings')">Open</button></div><div class="card"><h3>Fielding</h3><p>Catches · stumpings · run-outs</p><button class="btn" onclick="navigate('catchRecords')">Open</button></div><div class="card"><h3>Player Career</h3><p>Separate Test, ODI and T20 records.</p><button class="btn" onclick="navigate('careerRecords')">Open</button></div></div>`}


/* ============================================================
   COMPLETED MATCH -> CAREER / FORMAT / RANKING UPDATES
   ============================================================ */

function loadSavedPerformance(){
  /* Intentionally disabled: rankings must be identical across devices. */
}

function mergedCareerRecords(){
  if(!MANAGED_PLAYERS.length)return (DATA.career_records||[]).map(x=>JSON.parse(JSON.stringify(x)));
  return MANAGED_PLAYERS.map(player=>{
    const records=["Test","ODI","T20I"].map(format=>formatStatsForPlayer(player,format));
    const sum=field=>records.reduce((total,row)=>total+Number(row[field]||0),0);
    const highest=Math.max(0,...records.map(row=>Number(row.highest_score||0)));
    const base=(DATA.career_records||[]).find(row=>row.name===player.name)||{};
    const runs=sum("runs"), innings=sum("innings");
    const notOuts=records.reduce((total,row)=>{
      if(row.not_outs!==undefined&&row.not_outs!==null&&!(Number(row.not_outs)===0&&Number(row.innings)>0&&Number(row.batting_average)>0))return total+Number(row.not_outs||0);
      if(Number(row.innings)>0&&Number(row.batting_average)>0)return total+Math.max(0,Number(row.innings)-Number(row.runs||runs)/Number(row.batting_average));
      return total;
    },0);
    const dismissals=Math.max(0,innings-notOuts);
    const fifties=sum("fifties"), hundreds=sum("hundreds");
    return {
      ...base,
      name:player.name,
      team:player.team,
      short_team:player.team,
      role:player.role,
      image:player.image,
      matches:sum("matches"),
      innings,
      runs,
      average:dismissals>0?Number((runs/dismissals).toFixed(2)):(innings?Number((runs/innings).toFixed(2)):0),
      highest,
      hundreds,
      fifties,
      fifty_plus:fifties+hundreds,
      fours:sum("fours"),
      sixes:sum("sixes"),
      wickets:sum("wickets"),
      catches:sum("catches"),
      stumpings:sum("stumpings"),
      runouts:sum("run_outs")
    };
  });
}

function admin(){
 if(sessionStorage.getItem("nict_admin")==="true")return adminPanel();
 app.innerHTML=`<div class="admin-lock card"><h1>🔒 Admin</h1><p class="muted">Checking secure admin session...</p></div>`;
 fetch("/api/admin-auth",{cache:"no-store"}).then(async response=>{
   if(!response.ok)throw new Error(`Admin API returned HTTP ${response.status}`);
   return response.json();
 }).then(data=>{
   if(data.authenticated){sessionStorage.setItem("nict_admin","true");adminPanel()}
   else renderAdminLogin();
 }).catch(error=>{
   console.error("Admin session check failed:",error);
   renderAdminLogin("Admin API is unavailable here. Open the Vercel site or run `vercel dev` with ADMIN_PASSWORD configured.");
 });
}
function renderAdminLogin(message=""){
 app.innerHTML=`<div class="admin-lock card"><h1>🔒 Admin</h1><p class="muted">Enter the administrator password.</p>
 <form onsubmit="unlock();return false"><input id="adminPass" class="input" type="password" autocomplete="current-password" placeholder="Password" required>
 <button class="btn" type="submit">Sign in</button></form><p id="adminMsg" class="muted">${esc(message)}</p></div>`;
}
async function unlock(){
 const input=document.getElementById("adminPass"),message=document.getElementById("adminMsg");
 if(!input)return;
 try{
   const response=await fetch("/api/admin-auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:input.value})});
   const raw=await response.text();
   let data={};
   try{data=raw?JSON.parse(raw):{}}catch{}
   if(!response.ok){
     const message=response.status===404
       ?"Admin API is unavailable here. Open the Vercel site or run `vercel dev`."
       :response.status===401
         ?"Login failed. Check the password and the server-side ADMIN_PASSWORD setting."
         :data.error||`Admin login failed (HTTP ${response.status}).`;
     throw new Error(message);
   }
   sessionStorage.setItem("nict_admin","true");
   adminSection="dashboard";
   adminPanel();
 }catch(error){if(message)message.textContent=error.message}
}
async function lockAdmin(){
 try{await fetch("/api/admin-auth",{method:"DELETE"})}
 catch(error){console.error("Admin logout failed:",error)}
 sessionStorage.removeItem("nict_admin");
 admin();
}

function isMatchFinished(m){
  if(!m)return false;

  const status=String(
    m.status ||
    m.audit?.status ||
    ""
  ).toLowerCase();

  if(["completed","finished","result"].includes(status))return true;

  if(
    m.match_finished===true ||
    m.finished===true ||
    m.completed===true ||
    m.result_final===true
  )return true;

  const ds=Array.isArray(m.deliveries)?m.deliveries:[];
  if(!ds.length)return false;

  const last=ds[ds.length-1]||{};
  if(
    last.match_end===1 ||
    last.match_finished===true ||
    last.match_complete===true
  )return true;

  /*
    If the feed contains explicit innings_end markers for the final
    innings, the match is considered finished. This lets the admin
    approve player stats without a separate "Complete Match" button.
  */
  const expectedInnings=careerFormat(m.format)==="Test"?4:2;
  const inningsNumbers=[
    ...new Set(
      ds.map(d=>Number(d.innings||1))
    )
  ].sort((a,b)=>a-b);

  if(
    inningsNumbers.length>=expectedInnings &&
    Number(last.innings_end||0)===1
  )return true;

  return false;
}

function adminPanel(){
  if(sessionStorage.getItem("nict_admin")!=="true")return admin();
  const sections=[
    ["dashboard","Dashboard"],["matches","Match Management"],["players","Player Records Manager"],
    ["rankings","Ranking Manager"],["tournaments","Tournament Reset"],["statistics","Statistics"],["settings","Settings"]
  ];
  app.innerHTML=head("Admin Dashboard","Manage matches, player records and format-wise rankings")+
    `<div class="tabs admin-sections">${sections.map(([key,label])=>`<button class="btn ${adminSection===key?"":"secondary"}" onclick="setAdminSection('${key}')">${label}</button>`).join("")}</div>
     <div id="adminContent" class="admin-content"></div>
     <div class="section"><button class="btn secondary" onclick="lockAdmin()">Lock Admin</button></div>`;
  const content=document.getElementById("adminContent");
  if(adminSection==="dashboard"){
    content.innerHTML=`<div class="grid">
      <div class="card"><h3>Registered Players</h3><div class="big">${MANAGED_PLAYERS.length||DATA.career_records?.length||0}</div></div>
      <div class="card"><h3>Matches</h3><div class="big">${DATA.live_matches?.length||0}</div></div>
      <div class="card"><h3>Managed Rankings</h3><div class="big">${MANAGED_RANKINGS.length}</div></div>
      <div class="card"><h3>Formats</h3><div class="big">3</div><span class="muted">Test · ODI · T20I</span></div>
    </div><div class="section"><div class="notice">Approved match statistics continue to rebuild from the match database. A manually saved player-format record is stored separately and remains authoritative until an administrator changes it.</div></div>`;
  }else if(adminSection==="matches"){
    content.innerHTML=`<div class="notice">Manage match uploads, live controls and approval of completed-match statistics.</div>
      <div class="section upload-box"><h2>Upload Match JSON</h2>
        <input class="input file" id="jsonFile" type="file" accept=".json,application/json">
        <button class="btn" onclick="uploadJSON()">Upload Match</button><p id="uploadMsg" class="muted"></p>
      </div><div class="section"><h2>Matches</h2><div id="adminMatches"></div></div>`;
    renderAdminMatches();
  }else if(adminSection==="players"){
    renderPlayerManager();
  }else if(adminSection==="rankings"){
    renderRankingManager();
  }else if(adminSection==="tournaments"){
    renderTournamentResetManager();
  }else if(adminSection==="statistics"){
    content.innerHTML=`<div class="card"><h2>Statistics</h2>
      <p class="muted">Approved completed matches are rebuilt from the shared match store. Manual format records remain persisted separately and take precedence over generated values.</p>
      <button class="btn" onclick="rebuildCareerFromCompletedMatches()">Rebuild approved match statistics</button>
      <div class="section"><b>Registered players:</b> ${MANAGED_PLAYERS.length||DATA.career_records?.length||0} · <b>Approved matches:</b> ${(DATA.live_matches||[]).filter(match=>match.player_records_enabled===true).length}</div>
    </div>`;
  }else{
    content.innerHTML=`<div class="card"><h2>Settings</h2><p class="muted">Admin access uses an HttpOnly, SameSite session cookie. Configure ADMIN_PASSWORD and (recommended) ADMIN_SESSION_SECRET in Vercel environment variables.</p><button class="btn secondary" onclick="lockAdmin()">Sign out and lock dashboard</button></div>`;
  }
}
function setAdminSection(section){adminSection=section;adminPanel()}
const managerFields={
 batting:[
   ["matches","Matches"],["innings","Innings"],["runs","Runs"],["highest_score","Highest Score"],
   ["batting_average","Batting Average"],["strike_rate","Strike Rate"],["hundreds","Hundreds"],
   ["fifties","Fifties"],["fours","Fours"],["sixes","Sixes"]
 ],
 bowling:[
   ["bowling_matches","Matches"],["bowling_innings","Innings"],["wickets","Wickets"],["best_bowling","Best Bowling"],
   ["bowling_average","Bowling Average"],["economy_rate","Economy Rate"],["bowling_strike_rate","Strike Rate"],
   ["five_wicket_hauls","Five-wicket Hauls"],["ten_wicket_hauls","Ten-wicket Hauls"]
 ],
 fielding:[["catches","Catches"],["stumpings","Stumpings"],["run_outs","Run Outs"]]
};
const rankingFields={
 batting:[["matches","Matches"],["runs","Runs"],["average","Average"],["strike_rate","Strike Rate"]],
 bowling:[["matches","Matches"],["wickets","Wickets"],["bowling_average","Bowling Average"],["economy_rate","Economy Rate"]],
 "all-rounder":[["batting_average","Batting Average"],["bowling_average","Bowling Average"],["runs","Runs"],["wickets","Wickets"]]
};
let managedPlayerMessage="";
let rankingManagerMessage="";
let rankingPlayerSearch="";
let selectedManagedDraft=null;
let managerRecordDrafts={};
let managerProfileDrafts={};
function emptyManagedStats(){return {matches:0,innings:0,not_outs:0,runs:0,highest_score:0,batting_average:0,strike_rate:0,hundreds:0,fifties:0,fours:0,sixes:0,bowling_matches:0,bowling_innings:0,wickets:0,best_bowling:"—",bowling_average:0,economy_rate:0,bowling_strike_rate:0,five_wicket_hauls:0,ten_wicket_hauls:0,catches:0,stumpings:0,run_outs:0}}
function adminApi(path,options={}){
 return fetch(path,{cache:"no-store",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}})
   .then(async response=>{
     const body=await response.text();let data={};
     try{data=body?JSON.parse(body):{}}catch{data={error:body}}
     if(!response.ok)throw new Error(data.error||data.message||"Request failed");
     return data;
   });
}
async function renderTournamentResetManager(){
 const content=document.getElementById("adminContent");
 if(!content)return;
 content.innerHTML=`<div class="card empty">Loading tournaments…</div>`;
 try{
   const result=await adminApi("/api/tournaments");
   tournamentList=Array.isArray(result.tournaments)?result.tournaments:[];
   if(!selectedTournamentId&&tournamentList.length)selectedTournamentId=tournamentList[0].id;
   renderTournamentResetContent(result);
 }catch(error){
   content.innerHTML=`<div class="notice error-notice">${esc(error.message)}<br>Apply tournament_reset_migration.sql and verify Supabase environment variables.</div>`;
 }
}
function selectedTournament(){
 return tournamentList.find(t=>t.id===selectedTournamentId)||null;
}
function renderTournamentResetContent(result={}){
 const content=document.getElementById("adminContent");
 if(!content)return;
 const tournament=selectedTournament();
 const teamStats=(result.team_stats||[]).filter(row=>row.tournament_id===selectedTournamentId);
 const playerStats=(result.player_stats||[]).filter(row=>row.tournament_id===selectedTournamentId);
 content.innerHTML=`<div class="notice ${tournamentResetMessage?"success-notice":""}" id="tournamentResetNotice">${esc(tournamentResetMessage||"Reset only the selected tournament's points table, player statistics and tournament rankings.")}</div>
 <div class="card tournament-reset">
  <h2>Tournament Reset</h2>
  <label>Tournament<select class="input" id="tournamentResetSelect" onchange="setSelectedTournament(this.value)">
   ${tournamentList.map(t=>`<option value="${esc(t.id)}" ${t.id===selectedTournamentId?"selected":""}>${esc(t.name)}${t.season?` · ${esc(t.season)}`:""}</option>`).join("")}
  </select></label>
  ${tournament?`<div class="section">
   <b>Selected:</b> ${esc(tournament.name)} (${esc(tournament.id)})
   <div class="muted">${teamStats.length} team records · ${playerStats.length} player-format records</div>
   <div class="notice error-notice">This resets tournament points, tournament player statistics and tournament rankings. It does not reset player career records or historical matches.</div>
   <button class="btn danger" onclick="resetSelectedTournament()">Reset selected tournament</button>
  </div>`:`<div class="empty">No tournaments are available.</div>`}
 </div>`;
 tournamentResetMessage="";
}
function setSelectedTournament(id){
 selectedTournamentId=String(id||"");
 tournamentResetMessage="";
 renderTournamentResetManager();
}
async function resetSelectedTournament(){
 const tournament=selectedTournament();
 if(!tournament)return;
 if(!confirm(`Reset tournament "${tournament.name}"?\n\nThis clears its points table, tournament player statistics and tournament rankings.`))return;
 if(!confirm(`Second confirmation: permanently reset "${tournament.name}" only?`))return;
 try{
   tournamentResetMessage="Resetting tournament…";
   renderTournamentResetContent();
   const result=await adminApi("/api/tournaments",{method:"POST",body:JSON.stringify({action:"reset",tournament_id:tournament.id})});
   if(!result.ok)throw new Error(result.error||"Tournament reset failed");
   tournamentResetMessage=`${tournament.name} reset successfully.`;
   await renderTournamentResetManager();
 }catch(error){
   tournamentResetMessage=error.message;
   renderTournamentResetContent();
   document.getElementById("tournamentResetNotice")?.classList.add("error-notice");
 }
}
async function renderPlayerManager(){
 const content=document.getElementById("adminContent");
 if(!content)return;
 content.innerHTML=`<div class="card empty">Loading registered players…</div>`;
 try{
   await adminApi("/api/players",{method:"POST",body:JSON.stringify({action:"bootstrap"})});
   MANAGED_PLAYERS=await adminApi("/api/players");
   renderPlayerManagerContent();
 }catch(error){
   content.innerHTML=`<div class="notice error-notice">${esc(error.message)}<br>Run player_records_schema.sql and verify Supabase environment variables before managing players.</div>`;
 }
}
function selectedManagedPlayer(){
 return selectedManagedId==="__new__"
   ? selectedManagedDraft
   : MANAGED_PLAYERS.find(player=>player.id===selectedManagedId)||null;
}
function managedDraftKey(player,format){return `${player?.id||"new"}:${format}`}
function currentManagerStats(player,format){return managerRecordDrafts[managedDraftKey(player,format)]||formatStatsForPlayer(player,format)}
function currentManagerProfile(player){return managerProfileDrafts[player?.id||"new"]||player}
function renderPlayerManagerContent(){
 const content=document.getElementById("adminContent");
 if(!content)return;
 const selected=selectedManagedPlayer();
 const profile=selected?currentManagerProfile(selected):{};
 const rows=MANAGED_PLAYERS.map(player=>`<button class="managed-player-option ${player.id===selectedManagedId?"active":""}" onclick="selectManagedPlayer('${esc(player.id)}')">
   <b>${esc(player.name)}</b><small>${esc(player.team)} · ${esc(player.role)}</small></button>`).join("");
 const stats=selected?currentManagerStats(selected,managedFormat):emptyManagedStats();
 const statsForm=(section,title)=>`<fieldset class="manager-fieldset"><legend>${title}</legend><div class="manager-form-grid">
   ${managerFields[section].map(([key,label])=>`<label>${label}<input class="input manager-stat-input" data-stat="${key}" type="${key==="best_bowling"?"text":"number"}" ${key==="best_bowling"?"":"min=\"0\" step=\"any\""} value="${esc(stats[key]??(key==="best_bowling"?"—":0))}"></label>`).join("")}
 </div></fieldset>`;
 content.innerHTML=`<div class="notice ${managedPlayerMessage?"success-notice":""}" id="playerManagerNotice">${esc(managedPlayerMessage||"Manual records are stored per format and are not overwritten by match-stat rebuilding.")}</div>
 <div class="manager-layout">
  <aside class="card manager-list"><div class="manager-list-head"><h2>Players (${MANAGED_PLAYERS.length})</h2><button class="btn" onclick="newManagedPlayer()">Add player</button></div>
   <input class="input" id="managedPlayerSearch" placeholder="Search players" oninput="filterManagedPlayers(this.value)">
   <div id="managedPlayerOptions" class="managed-player-options">${rows||`<p class="muted">No players registered.</p>`}</div>
  </aside>
  <section class="card manager-editor">${selected?`
   <h2>${selectedManagedId==="__new__"?"Add player":"Edit player"}</h2>
   <form onsubmit="saveManagedPlayer();return false">
    <div class="manager-form-grid profile-fields">
     <label>Player Name<input class="input" id="managedName" maxlength="100" required value="${esc(profile.name||"")}"></label>
     <label>Team<input class="input" id="managedTeam" maxlength="100" required value="${esc(profile.team||"")}"></label>
     <label>Role<select class="input" id="managedRole">${["Batsman","Bowler","All-rounder","Wicketkeeper"].map(role=>`<option ${profile.role===role?"selected":""}>${role}</option>`).join("")}</select></label>
     <label>Country<input class="input" id="managedCountry" maxlength="80" value="${esc(profile.country||"India")}"></label>
     <label class="manager-wide">Player Image URL or site path<input class="input" id="managedImage" maxlength="500" placeholder="https://… or /assets/player.png" value="${esc(profile.image||"")}"></label>
    </div>
    <div class="tabs format-tabs">${["Test","ODI","T20I"].map(format=>`<button type="button" class="btn ${format===managedFormat?"":"secondary"}" onclick="setManagedFormat('${format}')">${format} Records</button>`).join("")}</div>
    ${statsForm("batting","Batting Statistics")}${statsForm("bowling","Bowling Statistics")}${statsForm("fielding","Fielding Statistics")}
    <div class="manager-actions"><button class="btn" type="submit">Save Player and ${managedFormat} Records</button>
     ${selectedManagedId!=="__new__"?`<button type="button" class="btn danger" onclick="deleteManagedPlayer()">Delete Player</button>`:""}
    </div>
   </form>`:`<div class="empty">Select a player or add a new player.</div>`}
  </section>
 </div>`;
 managedPlayerMessage="";
}
function filterManagedPlayers(value){
 const query=String(value||"").toLowerCase();
 document.querySelectorAll(".managed-player-option").forEach(button=>{
   button.hidden=!button.innerText.toLowerCase().includes(query);
 });
}
function selectManagedPlayer(id){selectedManagedId=id;selectedManagedDraft=null;managerRecordDrafts={};managerProfileDrafts={};managedPlayerMessage="";renderPlayerManagerContent()}
function newManagedPlayer(){
 selectedManagedId="__new__";
 selectedManagedDraft={name:"",team:"",role:"Batsman",country:"India",image:"",records:{Test:emptyManagedStats(),ODI:emptyManagedStats(),T20I:emptyManagedStats()}};
 managerRecordDrafts={};managerProfileDrafts={};managedFormat="Test";managedPlayerMessage="";renderPlayerManagerContent();
}
function setManagedFormat(format){
 const selected=selectedManagedPlayer();
 if(selected){
   const stats={...emptyManagedStats(),...currentManagerStats(selected,managedFormat)};
   document.querySelectorAll(".manager-stat-input").forEach(input=>{stats[input.dataset.stat]=input.type==="text"?input.value:Number(input.value||0)});
   managerRecordDrafts[managedDraftKey(selected,managedFormat)]=stats;
   managerProfileDrafts[selected.id||"new"]={
     ...currentManagerProfile(selected),
     name:document.getElementById("managedName").value,
     team:document.getElementById("managedTeam").value,
     role:document.getElementById("managedRole").value,
     country:document.getElementById("managedCountry").value,
     image:document.getElementById("managedImage").value
   };
 }
 managedFormat=format;renderPlayerManagerContent();
}
async function saveManagedPlayer(){
 const selected=selectedManagedPlayer();if(!selected)return;
 const activeStats={...emptyManagedStats(),...currentManagerStats(selected,managedFormat)};
 document.querySelectorAll(".manager-stat-input").forEach(input=>{activeStats[input.dataset.stat]=input.type==="text"?input.value:Number(input.value||0)});
 managerRecordDrafts[managedDraftKey(selected,managedFormat)]=activeStats;
 const records={[managedFormat]:activeStats};
 const player={...(selected.id?{id:selected.id}:{}),name:document.getElementById("managedName").value.trim(),team:document.getElementById("managedTeam").value.trim(),role:document.getElementById("managedRole").value,country:document.getElementById("managedCountry").value.trim(),image:document.getElementById("managedImage").value.trim()};
 managerProfileDrafts[selected.id||"new"]=player;
 const profileDraft={...selected,...player,records:{...(selected.records||{}),[managedFormat]:activeStats}};
 if(selectedManagedId==="__new__")selectedManagedDraft=profileDraft;
 else MANAGED_PLAYERS=MANAGED_PLAYERS.map(item=>item.id===selected.id?profileDraft:item);
 try{
   await adminApi("/api/players",{method:"POST",body:JSON.stringify({player,records})});
   MANAGED_PLAYERS=await adminApi("/api/players");
   selectedManagedId=selected.id||MANAGED_PLAYERS.find(item=>item.name===player.name)?.id||"";
   if(!selected.id&&selectedManagedId){
     for(const format of ["Test","ODI","T20I"]){
       const draft=managerRecordDrafts[`new:${format}`];
       if(draft)managerRecordDrafts[`${selectedManagedId}:${format}`]=draft;
       delete managerRecordDrafts[`new:${format}`];
     }
   }
   selectedManagedDraft=null;delete managerRecordDrafts[managedDraftKey(selected,managedFormat)];managedPlayerMessage=`Player profile and ${managedFormat} records saved.`;
   delete managerProfileDrafts[selected.id||"new"];
   renderPlayerManagerContent();
 }catch(error){managedPlayerMessage=error.message;renderPlayerManagerContent();const notice=document.getElementById("playerManagerNotice");if(notice)notice.classList.add("error-notice")}
}
async function deleteManagedPlayer(){
 const selected=selectedManagedPlayer();if(!selected||!confirm(`Delete ${selected.name}? This also removes the player's rankings.`))return;
 try{
   await adminApi(`/api/players?id=${encodeURIComponent(selected.id)}`,{method:"DELETE"});
   MANAGED_PLAYERS=await adminApi("/api/players");selectedManagedId="";managedPlayerMessage="Player deleted.";renderPlayerManagerContent();
 }catch(error){managedPlayerMessage=error.message;renderPlayerManagerContent();document.getElementById("playerManagerNotice")?.classList.add("error-notice")}
}
async function renderRankingManager(){
 const content=document.getElementById("adminContent");
 if(!content)return;
 content.innerHTML=`<div class="card empty">Loading rankings…</div>`;
 try{
   await adminApi("/api/players",{method:"POST",body:JSON.stringify({action:"bootstrap"})});
   MANAGED_PLAYERS=await adminApi("/api/players");
   const result=await adminApi("/api/rankings");
   MANAGED_RANKINGS=result.rankings||[];
   renderRankingManagerContent(result.updated_at);
 }catch(error){content.innerHTML=`<div class="notice error-notice">${esc(error.message)}</div>`}
}
function renderRankingManagerContent(updatedAt=""){
 const content=document.getElementById("adminContent");if(!content)return;
 const rows=MANAGED_RANKINGS.filter(row=>row.format===rankingAdminFormat&&row.category===rankingAdminCategory).sort((a,b)=>a.position-b.position);
 const categoryFields=rankingFields[rankingAdminCategory];
 const editing=rows.find(row=>row.player_id===editingRankingPlayerId);
 const latestUpdate=updatedAt||MANAGED_RANKINGS.map(row=>row.updated_at).filter(Boolean).sort().at(-1)||"";
 const candidatePlayers=MANAGED_PLAYERS.filter(player=>
   player.name.toLowerCase().includes(rankingPlayerSearch.toLowerCase())&&
   !MANAGED_RANKINGS.some(row=>row.format===rankingAdminFormat&&row.category===rankingAdminCategory&&row.player_id===player.id&&row.player_id!==editingRankingPlayerId)
 );
 content.innerHTML=`<div class="notice ${rankingManagerMessage?"success-notice":""}" id="rankingManagerNotice">${esc(rankingManagerMessage||`Latest update: ${latestUpdate?new Date(latestUpdate).toLocaleString():"No rankings yet"}`)}</div>
 <div class="tabs format-tabs">${["Test","ODI","T20I"].map(format=>`<button class="btn ${format===rankingAdminFormat?"":"secondary"}" onclick="setRankingAdminFormat('${format}')">${format} Rankings</button>`).join("")}</div>
 <div class="tabs format-tabs">${[["batting","Batting"],["bowling","Bowling"],["all-rounder","All-rounder"]].map(([key,label])=>`<button class="btn ${key===rankingAdminCategory?"":"secondary"}" onclick="setRankingAdminCategory('${key}')">${label}</button>`).join("")}</div>
 <div class="manager-actions"><button class="btn secondary" onclick="sortAdminRankings()">Sort by rating points</button>
 <span class="muted">Players are unique within each format and category.</span></div>
 ${table(["Position","Player","Rating","Matches","Main Statistics","Actions"],rows.map(row=>`<tr>
  <td>${row.position}</td><td>${esc(row.player?.name||"")}</td><td>${row.rating_points}</td><td>${row.matches||0}</td>
  <td>${categoryFields.map(([key,label])=>`${label}: ${esc(row[key]??0)}`).join(" · ")}</td>
  <td><button class="btn secondary" onclick="editAdminRanking('${esc(row.player_id)}')">Edit</button>
  <button class="btn danger" onclick="removeAdminRanking('${esc(row.player_id)}')">Remove</button></td></tr>`))}
 <section class="card ranking-editor"><h2>${editing?"Edit ranking":"Add player to ranking"}</h2>
  <form onsubmit="saveAdminRanking();return false">
   <div class="manager-form-grid">
    <label>Search players<input class="input" value="${esc(rankingPlayerSearch)}" oninput="filterRankingPlayers(this.value)"></label>
    <label>Player<select id="rankingPlayerId" class="input" required ${editing?"disabled":""}>
     ${editing?`<option value="${esc(editing.player_id)}" selected>${esc(editing.player?.name||"")}</option>`:candidatePlayers.map(player=>`<option value="${esc(player.id)}">${esc(player.name)} · ${esc(player.team)}</option>`).join("")}
    </select></label>
    <label>Position<input class="input" id="rankingPosition" type="number" min="1" step="1" required value="${editing?.position||rows.length+1}"></label>
    <label>Rating Points<input class="input" id="rankingRating" type="number" min="0" step="any" required value="${editing?.rating_points||0}"></label>
    ${categoryFields.map(([key,label])=>`<label>${label}<input class="input" id="ranking-${key}" type="number" min="0" step="any" value="${editing?.[key]||0}"></label>`).join("")}
    <label class="checkbox-field"><input id="manualRankingPosition" type="checkbox" ${editing?"checked":""}> Keep this position manually</label>
   </div>
   <div class="manager-actions"><button class="btn" type="submit">${editing?"Save ranking":"Add to ranking"}</button>${editing?`<button class="btn secondary" type="button" onclick="cancelRankingEdit()">Cancel</button>`:""}</div>
  </form>
 </section>`;
 rankingManagerMessage="";
}
function setRankingAdminFormat(format){rankingAdminFormat=format;editingRankingPlayerId="";renderRankingManagerContent()}
function setRankingAdminCategory(category){rankingAdminCategory=category;editingRankingPlayerId="";renderRankingManagerContent()}
function editAdminRanking(playerId){editingRankingPlayerId=playerId;renderRankingManagerContent()}
function cancelRankingEdit(){editingRankingPlayerId="";renderRankingManagerContent()}
function filterRankingPlayers(value){
 rankingPlayerSearch=String(value||"");
 const select=document.getElementById("rankingPlayerId");
 if(!select||select.disabled)return;
 const selected=select.value;
 const candidates=MANAGED_PLAYERS.filter(player=>
   player.name.toLowerCase().includes(rankingPlayerSearch.toLowerCase())&&
   !MANAGED_RANKINGS.some(row=>row.format===rankingAdminFormat&&row.category===rankingAdminCategory&&row.player_id===player.id&&row.player_id!==editingRankingPlayerId)
 );
 select.innerHTML=candidates.map(player=>`<option value="${esc(player.id)}" ${player.id===selected?"selected":""}>${esc(player.name)} · ${esc(player.team)}</option>`).join("");
}
async function saveAdminRanking(){
 const playerId=editingRankingPlayerId||document.getElementById("rankingPlayerId")?.value;
 if(!playerId)return;
 const stats=Object.fromEntries(rankingFields[rankingAdminCategory].map(([key])=>[key,Number(document.getElementById(`ranking-${key}`).value||0)]));
 const payload={format:rankingAdminFormat,category:rankingAdminCategory,player_id:playerId,position:Number(document.getElementById("rankingPosition").value),rating_points:Number(document.getElementById("rankingRating").value),stats,manual_position:document.getElementById("manualRankingPosition").checked};
 try{
   await adminApi("/api/rankings",{method:"POST",body:JSON.stringify(payload)});
   const result=await adminApi("/api/rankings");MANAGED_RANKINGS=result.rankings||[];
   editingRankingPlayerId="";rankingManagerMessage="Ranking saved.";renderRankingManagerContent(result.updated_at);
 }catch(error){rankingManagerMessage=error.message;renderRankingManagerContent();document.getElementById("rankingManagerNotice")?.classList.add("error-notice")}
}
async function removeAdminRanking(playerId){
 if(!confirm("Remove this player from the selected ranking?"))return;
 try{
   await adminApi(`/api/rankings?format=${encodeURIComponent(rankingAdminFormat)}&category=${encodeURIComponent(rankingAdminCategory)}&player_id=${encodeURIComponent(playerId)}`,{method:"DELETE"});
   const result=await adminApi("/api/rankings");MANAGED_RANKINGS=result.rankings||[];rankingManagerMessage="Player removed from ranking.";renderRankingManagerContent(result.updated_at);
 }catch(error){rankingManagerMessage=error.message;renderRankingManagerContent();document.getElementById("rankingManagerNotice")?.classList.add("error-notice")}
}
async function sortAdminRankings(){
 try{
   await adminApi("/api/rankings",{method:"POST",body:JSON.stringify({action:"sort",format:rankingAdminFormat,category:rankingAdminCategory})});
   const result=await adminApi("/api/rankings");MANAGED_RANKINGS=result.rankings||[];rankingManagerMessage="Sorted by rating points.";renderRankingManagerContent(result.updated_at);
 }catch(error){rankingManagerMessage=error.message;renderRankingManagerContent();document.getElementById("rankingManagerNotice")?.classList.add("error-notice")}
}

let __nictCompleting=false;
async function autoCompleteFinishedMatches(){
 if(__nictCompleting)return;
 const candidates=(DATA.live_matches||[]).filter(m=>
   m && isMatchFinished(m) && String(m.status||"").toLowerCase()!=="completed"
 );
 if(!candidates.length)return;
 __nictCompleting=true;
 try{
   for(const m of candidates){
     const result=deriveCompletedMatchResult(m);
     const updated={...m,status:"completed",winner:result.winner||m.winner||"",result:result.text||m.result||"Match completed",completed_at:m.completed_at||new Date().toISOString(),player_records_enabled:m.player_records_enabled===true,player_stats_approved:m.player_stats_approved===true};
     await adminCloud("POST",updated,m.match_id);
   }
   DATA.live_matches=await cloudMatches();
   localStorage.setItem("nict_uploaded_matches",JSON.stringify(DATA.live_matches||[]));
 }catch(e){console.warn("Automatic match completion sync failed:",e);}
 finally{__nictCompleting=false;}
}

async function rebuildCareerFromCompletedMatches(showMessage=true){
  try{
    const r=await fetch("/api/stats",{cache:"no-store"});
    if(!r.ok)throw new Error(await r.text()||"Stats server unavailable");
    const s=await r.json();

    if(s.career_records)DATA.career_records=s.career_records;
    if(s.players_format)DATA.players_format=s.players_format;
    if(s.batting_rankings)DATA.batting_rankings=s.batting_rankings;
    if(s.bowling_rankings)DATA.bowling_rankings=s.bowling_rankings;
    if(s.ratings)DATA.ratings=s.ratings;
    if(s.opponent_records)DATA.opponent_records=s.opponent_records;

    localStorage.setItem("nict_career_records",JSON.stringify(DATA.career_records||[]));
    localStorage.setItem("nict_players_format",JSON.stringify(DATA.players_format||[]));
    renderAdminMatches();
    render();
    if(showMessage)alert("Player career statistics have been refreshed from the shared completed-match data.");
  }catch(e){
    if(showMessage)alert("Could not update player stats: "+e.message);
  }
}

async function updatePlayerStats(index){
  const m=DATA.live_matches?.[index];
  if(!m)return;

  if(sessionStorage.getItem("nict_admin")!=="true"){
    alert("Admin authentication required.");
    return;
  }

  if(!isMatchFinished(m)){
    alert(
      "Player career cannot be updated yet. Finish the match first, then use Update Stats of Player."
    );
    return;
  }

  if(m.player_records_enabled===true){
    if(!confirm("Player stats are already approved for this match. Rebuild shared player statistics again?"))return;
  }else if(!confirm(
    `Allow player career statistics for ${st(m.team_a)} vs ${st(m.team_b)}?`
  )){
    return;
  }

  const result=deriveCompletedMatchResult(m);
  const now=new Date().toISOString();

  const updated={
    ...m,
    status:"completed",
    winner:result.winner||m.winner||"",
    result:result.text||m.result||(
      result.type==="WIN"
        ? `${result.winner} won`
        : result.type==="TIE"
          ? "Match tied"
          : "No Result"
    ),
    completed_at:m.completed_at||now,
    player_records_enabled:true,
    player_stats_approved:true,
    player_stats_approved_at:now
  };

  try{
    await adminCloud("POST",updated,m.match_id);

    DATA.live_matches=await cloudMatches();
    localStorage.setItem(
      "nict_uploaded_matches",
      JSON.stringify(DATA.live_matches||[])
    );

    await rebuildCareerFromCompletedMatches();
  }catch(e){
    alert("Could not approve player stats: "+e.message);
  }
}

function renderAdminMatches(){
  const box=document.getElementById("adminMatches");
  if(!box)return;

  const local=Array.isArray(DATA.live_matches)?DATA.live_matches:[];

  const rows=local.map((m,i)=>{
    const status=String(m.status||"upcoming").toLowerCase();
    const finished=isMatchFinished(m);
    const started=["live","in_progress","started"].includes(status);
    const statsApproved=m.player_records_enabled===true;

    return `<div class="match-card">
      <b>${esc(st(m.team_a))} vs ${esc(st(m.team_b))}</b>
      <div class="muted">${esc(m.format||"")} · ${esc(m.match_id||"")}</div>

      <div class="notice">
        Status: <b>${esc(status.toUpperCase())}</b>
        ${m.result?` · ${esc(m.result)}`:""}
        ${finished?` · <b>MATCH FINISHED</b>`:""}
        ${statsApproved?` · <b>PLAYER STATS APPROVED</b>`:""}
      </div>

      <div class="event-controls">
        <label>Event after
          <select id="eventBall${i}" class="input">
            ${eventBallOptions(m)}
          </select>
        </label>

        <button class="btn"
          onclick="addMatchEvent(${i},'rain')">
          Rain
        </button>

        <button class="btn"
          onclick="addMatchEvent(${i},'suspend')">
          Suspend Match
        </button>

        <button class="btn secondary"
          onclick="resumeMatch(${i})">
          Resume Match
        </button>
      </div>

      <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn"
          onclick="useUploaded(${i})"
          ${started||finished?"disabled":""}>
          Start Match
        </button>

        <button class="btn"
          onclick="updatePlayerStats(${i})"
          ${finished?"":"disabled"}>
          Update Stats of Player
        </button>

        <button class="btn delete-match-btn" onclick="deleteCurrentLiveMatch(${i})" ${finished?"disabled":""}>Delete Match</button>
      </div>
    </div>`;
  }).join("");

  box.innerHTML=rows||`<div class="empty">No matches available.</div>`;
}

function eventBallOptions(m){
  const count=(m.deliveries||[]).length;
  return Array.from(
    {length:count+1},
    (_,i)=>`<option value="${i}">
      ${i===0?"Before first ball":`After ball ${i}`}
    </option>`
  ).join("");
}

async function addMatchEvent(index,type){
  const m=DATA.live_matches?.[index];
  if(!m)return;

  if(sessionStorage.getItem("nict_admin")!=="true"){
    alert("Admin authentication required.");
    return;
  }

  const afterBall=Number(
    document.getElementById(`eventBall${index}`)?.value||0
  );

  const events=Array.isArray(m.events)
    ?m.events.filter(e=>!(
        Number(e.afterBall)===afterBall &&
        e.type===type
      ))
    :[];

  events.push({
    type,
    afterBall,
    resumed:false,
    created_at:new Date().toISOString()
  });

  try{
    const updated={...m,events};
    await adminCloud("POST",updated,m.match_id);
    DATA.live_matches=await cloudMatches();
    localStorage.setItem(
      "nict_uploaded_matches",
      JSON.stringify(DATA.live_matches||[])
    );
    renderAdminMatches();
  }catch(e){
    alert("Could not save match event: "+e.message);
  }
}

async function resumeMatch(index){
  const m=DATA.live_matches?.[index];
  if(!m)return;

  if(sessionStorage.getItem("nict_admin")!=="true"){
    alert("Admin authentication required.");
    return;
  }

  const events=(m.events||[]).map(e=>(
    e.type==="rain"||e.type==="suspend"
      ?{...e,resumed:true,resumed_at:new Date().toISOString()}
      :e
  ));

  try{
    const updated={
      ...m,
      events,
      match_suspended:false
    };

    await adminCloud("POST",updated,m.match_id);
    DATA.live_matches=await cloudMatches();
    localStorage.setItem(
      "nict_uploaded_matches",
      JSON.stringify(DATA.live_matches||[])
    );
    renderAdminMatches();
  }catch(e){
    alert("Could not resume match: "+e.message);
  }
}

function parseFilename(name){
 const clean=name.replace(/\.[^.]+$/,"");
 const m=clean.match(/(.+?)_vs_(.+)$/i);
 return m?{a:st(m[1]),b:st(m[2])}:null;
}
async function uploadJSON(){
  const input=document.getElementById("jsonFile");
  const msg=document.getElementById("uploadMsg");
  const f=input?.files?.[0];

  if(!f){
    if(msg)msg.textContent="Choose a JSON file.";
    return;
  }

  if(!/\.json$/i.test(f.name)){
    if(msg)msg.textContent="Upload failed: please choose a .json file.";
    return;
  }

  try{
    if(msg)msg.textContent="Reading JSON file...";

    const d=JSON.parse(await f.text());
    const fn=parseFilename(f.name);

    if(!d||typeof d!=="object"||Array.isArray(d)){
      throw new Error("Invalid match JSON.");
    }

    if(!Array.isArray(d.deliveries)){
      throw new Error("JSON must contain a deliveries array.");
    }

    validateDeliveryFeed(d.deliveries);

    if(fn){
      d.team_a=fn.a;
      d.team_b=fn.b;
    }

    d.team_a=st(d.team_a||"");
    d.team_b=st(d.team_b||"");

    if(!d.team_a||!d.team_b){
      throw new Error("Team names missing.");
    }

    d.file_name=f.name;
    d.match_id=d.match_id||f.name.replace(/\.json$/i,"");

    if(!d.match_id)d.match_id="MATCH_"+Date.now();

    d.status="upcoming";
    d.started_at=null;
    d.points_table_enabled=false;
    d.player_records_enabled=false;
    d.rankings_enabled=false;
    d.records_applied=false;

    const inningsOrder=deriveInningsOrder(d);
    d.batting_first=inningsOrder.first;
    d.batting_second=inningsOrder.second;
    d.innings_order=[inningsOrder.first,inningsOrder.second];

    d.deliveries=d.deliveries.map(x=>{
      const inn=Number(x.innings||1);
      const batting=st(x.batsman_team||x.batting_team||"")||(inn===1?inningsOrder.first:inningsOrder.second);
      const bowling=st(x.bowling_team||"")||(batting===d.team_a?d.team_b:d.team_a);
      return {...x,batsman_team:batting,bowling_team:bowling};
    });

    d.events=Array.isArray(d.events)?d.events:[];

    if(msg)msg.textContent="Uploading match to shared server...";

    await adminCloud("POST",d);

    DATA.live_matches=await cloudMatches();
    localStorage.setItem(
      "nict_uploaded_matches",
      JSON.stringify(DATA.live_matches||[])
    );

    if(msg)msg.textContent=`Uploaded successfully: ${d.team_a} vs ${d.team_b}`;

    input.value="";
    renderAdminMatches();

  }catch(e){
    console.error("Match upload failed:",e);
    if(msg)msg.textContent="Upload failed: "+(e.message||"Unknown error");
  }
}
async function useUploaded(i){
  const m=DATA.live_matches?.[i];if(!m)return;
  try{
    const updated={...m,status:"live",started_at:new Date().toISOString()};
    await adminCloud("POST",updated);
    DATA.live_matches=await cloudMatches();
    const fresh=DATA.live_matches.find(x=>String(x.match_id)===String(m.match_id))||updated;
    localStorage.setItem("nict_active_match_id",String(fresh.match_id));
    view="live";render();
  }catch(e){alert("Could not start shared live match: "+e.message)}
}
async function deleteCurrentLiveMatch(i){
  const m=DATA.live_matches?.[i]; if(!m)return;
  if(sessionStorage.getItem("nict_admin")!=="true"){alert("Admin authentication required.");return;}
  if(isMatchFinished(m)||String(m.status||"").toLowerCase()==="completed"){
    alert("Completed matches cannot be deleted.");
    return;
  }
  const name=`${st(m.team_a)} vs ${st(m.team_b)}`;
  if(!confirm(`Delete this match?\n\n${name}\n\nThis permanently removes its saved scorecard from all devices.`))return;
  try{
    await adminCloud("DELETE",null,m.match_id);
    DATA.live_matches=(DATA.live_matches||[]).filter(x=>String(x.match_id||x.id||"")!==String(m.match_id||m.id||""));
    localStorage.setItem("nict_uploaded_matches",JSON.stringify(DATA.live_matches||[]));
    if(String(localStorage.getItem("nict_active_match_id")||"")===String(m.match_id)){
      localStorage.removeItem("nict_active_match_id"); localStorage.removeItem("nict_active_match");
      if(view==="live")navigate("home");
    }
    renderAdminMatches();
    alert("Match deleted from the shared server.");
  }catch(e){alert("Delete failed: "+e.message)}
}
// Protected backward-compatible alias.
async function deleteUploaded(i){return deleteCurrentLiveMatch(i)}

function bootNica(){
  app=document.getElementById("app");
  if(!app){
    console.error("NICA could not start: #app was not found.");
    return;
  }
  initNavigation();
  loadData().catch(error=>{
    console.error("NICA startup failed:",error);
    app.innerHTML=`<div class="card empty"><b>Unable to load NICA.</b><br>${esc(error?.message||error)}</div>`;
  });
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bootNica,{once:true});
else bootNica();
