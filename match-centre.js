(function(){
  "use strict";

  function render(ctx){
    const tab=ctx.scoreTab||"summary";
    return `<div class="score-page match-centre">
      ${matchHeader(ctx)}
      ${scoreTabs(ctx)}
      <div class="score-layout">
        <main class="score-main">
          ${liveSituation(ctx)}
          ${tabContent(ctx,tab)}
        </main>
        <aside class="score-sidebar">
          ${matchSidebar(ctx)}
        </aside>
      </div>
    </div>`;
  }

  function matchHeader(ctx){
    const h=ctx.helpers,m=ctx.m;
    const a=h.st(m.team_a),b=h.st(m.team_b);
    const series=m.series||m.tournament||m.competition||"NICA Cricket";
    const matchNo=m.match_number||m.match_id||"Match";
    const date=m.match_date||m.date||m.started_at;
    const status=ctx.statusLabel||"LIVE";
    const statusClass=/result|completed|abandoned|no result/i.test(status)?"is-result":"is-live";
    return `<div class="score-breadcrumb">NICA CRICKET <span>/</span> ${h.esc(series)} <span>/</span> ${h.esc(m.format||"Match")}</div>
      <section class="espn-match-header" id="score-summary">
        <div class="match-kicker">
          <span class="match-status ${statusClass}">${h.esc(status)}</span>
          <span>${h.esc(series)} · ${h.esc(matchNo)}${ctx.testSession?` · DAY ${ctx.testSession.day}`:""}</span>
        </div>
        <h1>${h.esc(a)} vs ${h.esc(b)}</h1>
        <p class="match-subline">${h.esc(m.venue||"Venue TBA")} · ${h.esc(formatDate(date))}</p>
        <div class="team-scoreboard">
          ${teamScoreRow(ctx,a)}
          ${teamScoreRow(ctx,b)}
        </div>
        <div class="match-callout">${h.esc(ctx.eventText||h.tossSummary(m))}</div>
      </section>`;
  }

  function teamScoreRow(ctx,team){
    const h=ctx.helpers,m=ctx.m;
    const innings=[...new Set(ctx.prepared.filter(d=>h.st(d.batsman_team||d.batting_team)===team).map(d=>Number(d.innings||1)))];
    const summary=innings.length
      ?innings.map(n=>{
          const part=ctx.prepared.filter(d=>Number(d.innings||1)===n);
          const x=h.calcMatch(part,m,n);
          return `<strong>${x.runs}/${x.wickets}</strong><span>${x.overs} ov</span>`;
        }).join(`<span class="innings-separator">&amp;</span>`)
      :`<span class="team-yet">Yet to bat</span>`;
    return `<div class="team-score-row ${ctx.state.team===team&&!ctx.resultText?"is-batting":""}">
      <div class="team-identity">${h.logo(team,"score-team-logo")}<div><b>${h.esc(team)}</b><small>${ctx.state.team===team&&!ctx.resultText?"Batting":""}</small></div></div>
      <div class="team-score-value">${summary}</div>
    </div>`;
  }

  function formatDate(value){
    if(!value)return "Date TBA";
    const date=new Date(value);
    return Number.isNaN(date.getTime())?String(value):date.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});
  }

  function scoreTabs(ctx){
    const items=[
      ["summary","Summary"],
      ["scorecard","Scorecard"],
      ["commentary","Commentary"],
      ["discussions","Discussions"],
      ["match-stats","Match Stats"],
      ["series-stats","Series Stats"]
    ];
    return `<nav class="score-tabs match-centre-tabs" aria-label="Match sections">
      ${items.map(([key,label])=>`<button type="button" class="${ctx.scoreTab===key?"active":""}" onclick="setScoreTab('${key}')">${label}</button>`).join("")}
    </nav>`;
  }

  function tabContent(ctx,tab){
    if(tab==="summary")return summaryTab(ctx);
    if(tab==="commentary")return commentaryTab(ctx);
    if(tab==="discussions")return discussionsTab(ctx);
    if(tab==="match-stats")return matchStatsTab(ctx);
    if(tab==="series-stats")return seriesStatsTab(ctx);
    return scorecardTab(ctx);
  }

  function liveSituation(ctx){
    const h=ctx.helpers,s=ctx.state,m=ctx.m;
    let target="",required="",ballsRemaining="",rrr="";
    if(Number(s.innings||1)===2){
      const first=h.calcMatch(ctx.prepared,m,1);
      const targetRuns=first.runs+1;
      const remaining=Math.max(0,targetRuns-s.runs);
      const balls=s.maxOvers===null?null:Math.max(0,s.maxOvers*6-s.legalBalls);
      target=`Target ${targetRuns}`;
      required=`${remaining} run${remaining===1?"":"s"} needed`;
      ballsRemaining=balls===null?"":`${balls} ball${balls===1?"":"s"} remaining`;
      rrr=balls===null||balls===0?"":`RRR ${(remaining/(balls/6)).toFixed(2)}`;
    }
    const batsmen=[s.striker,s.nonStriker].filter(Boolean).map((x,i)=>`
      <div class="current-batter ${i===0?"striker":""}">
        <span>${h.esc(x.name)}${i===0?" *":""}</span>
        <b>${x.runs} <small>(${x.balls})</small></b>
        <small>${x.fours} fours · ${x.sixes} sixes · ${x.balls?(x.runs/x.balls*100).toFixed(2):"0.00"} SR</small>
      </div>`).join("");
    return `<section class="live-strip match-live-strip" id="score-live">
      <div><span class="live-dot"></span><b>${h.esc(ctx.statusLabel||"LIVE")}</b><small>Innings ${s.innings}</small></div>
      <div class="live-total"><strong>${s.runs}/${s.wickets}</strong><span>${s.overs} ov · CRR ${s.crr}</span></div>
      <div class="live-chase">${target?`<b>${target}</b><span>${required}</span><small>${ballsRemaining}${rrr?` · ${rrr}`:""}</small>`:"<b>Current innings</b><span>Live match situation</span>"}</div>
      <div class="current-batters">${batsmen||"<span class='muted'>Waiting for the first batter.</span>"}</div>
      <div class="current-bowler"><span>Current bowler</span><b>${h.esc(s.bowler?.name||"—")}</b><small>${s.bowler?.overs||"0.0"} ov · ${s.bowler?.runs||0}/${s.bowler?.wickets||0} · ${s.bowler?.legal?(s.bowler.runs/(s.bowler.legal/6)).toFixed(2):"0.00"} Econ</small></div>
    </section>`;
  }

  function matchSidebar(ctx){
    const h=ctx.helpers,m=ctx.m,s=ctx.state;
    const officials=[m.umpire_1,m.umpire_2,m.referee].filter(Boolean).join(" · ");
    const recent=ctx.prepared.slice(-6).map(d=>h.ballChip(d)).join("");
    return `<section class="espn-panel"><div class="panel-heading"><h2>Match details</h2></div><dl class="match-details">
      <div><dt>Venue</dt><dd>${h.esc(m.venue||"Venue TBA")}</dd></div>
      <div><dt>Toss</dt><dd>${h.esc(h.tossSummary(m))}</dd></div>
      <div><dt>Officials</dt><dd>${h.esc(officials||"Not available")}</dd></div>
      <div><dt>Partnership</dt><dd>${s.partnership.runs} runs · ${s.partnership.balls} balls</dd></div>
      <div><dt>Current bowler</dt><dd>${h.esc(s.bowler?.name||"—")} · ${s.bowler?.overs||"0.0"} · ${s.bowler?.runs||0}/${s.bowler?.wickets||0}</dd></div>
    </dl></section>
    <section class="espn-panel"><div class="panel-heading"><h2>Recent balls</h2></div><div class="recent-balls">${recent||"<span class='muted'>Waiting for first delivery.</span>"}</div></section>`;
  }

  function inningsStates(ctx){
    const h=ctx.helpers,m=ctx.m;
    const count=h.careerFormat(m.format)==="Test"?4:2;
    return Array.from({length:count},(_,i)=>{
      const innings=i+1;
      const data=ctx.prepared.filter(d=>Number(d.innings||1)===innings);
      return {innings,data,state:h.calcMatch(data,m,innings)};
    });
  }

  function scorecardTab(ctx){
    const h=ctx.helpers;
    const cards=inningsStates(ctx).map(({innings,data,state})=>{
      const team=state.team;
      const pending=!data.length;
      const expanded=ctx.scorecardExpandedInnings.has(innings);
      const heading=`<div class="innings-heading">
        <div><span>Innings ${innings}</span><h2>${h.esc(team)}</h2></div>
        <div class="innings-heading-actions">${pending?"<b>Yet to bat</b>":`<div class="innings-total"><b>${state.runs}/${state.wickets}</b><span>${state.overs} overs</span></div>`}<button type="button" onclick="toggleInnings(${innings})">${expanded?"Collapse":"Expand"}</button></div>
      </div>`;
      if(pending)return `<section class="espn-panel innings-panel is-pending">${heading}</section>`;
      return `<section class="espn-panel innings-panel">${heading}
        <div class="innings-content ${expanded?"":"is-collapsed"}">
          ${battingTable(ctx,state)}
          ${extrasLine(state)}
          ${inningsSummary(ctx,state)}
          ${fallOfWickets(state)}
          ${partnerships(state)}
          <div class="bowling-title">${h.esc(team===h.st(ctx.m.team_a)?h.st(ctx.m.team_b):h.st(ctx.m.team_a))} bowling</div>
          ${bowlingTable(ctx,state)}
        </div>
      </section>`;
    }).join("");
    return `<section class="innings-list" id="score-card">${cards}</section>`;
  }

  function battingTable(ctx,state){
    const h=ctx.helpers,m=ctx.m,team=state.team;
    const xi=m.playing_xi?.[team]||ctx.DATA.squads?.[team]?.filter(x=>x.playing_xi).map(x=>x.name)||[];
    const names=[...new Set([...xi,...Object.keys(state.bat)])];
    const rows=names.map(name=>{
      const x=state.bat[name];
      const player=ctx.managedPlayers.find(p=>p.name===name);
      const image=player?.image?`<img class="score-player-image" src="${h.esc(player.image)}" alt="">`:"";
      if(!x)return `<tr class="yet-row"><td>${image}${h.playerLink(name)}<small>yet to bat</small></td><td>—</td><td colspan="5">—</td></tr>`;
      const striker=name===state.striker?.name;
      const dismissal=x.out?(x.dismissal||"dismissed"):(striker?"not out":"not out");
      return `<tr class="${striker?"current-batter-row":""}">
        <td>${image}${h.playerLink(name)}${striker&&!x.out?" <b>*</b>":""}<small>${x.out?"out":striker?"currently batting":"not out"}</small></td>
        <td>${h.esc(dismissal)}</td><td class="num strong">${x.runs}</td><td class="num">${x.balls}</td>
        <td class="num">${x.fours}</td><td class="num">${x.sixes}</td>
        <td class="num">${x.balls?(x.runs/x.balls*100).toFixed(2):"0.00"}</td>
      </tr>`;
    }).join("");
    return `<div class="score-table-scroll"><table class="espn-score-table batting-score-table"><thead><tr><th>Batter</th><th>Dismissal</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function bowlingTable(ctx,state){
    const h=ctx.helpers;
    const innings=ctx.prepared.filter(d=>Number(d.innings||1)===state.innings);
    const rows=Object.values(state.bowl).map(x=>{
      let wides=0,noBalls=0;
      for(const d of innings.filter(d=>h.st(d.bowler)===h.st(x.name))){
        const ex=h.deliveryExtrasBreakdown(d);
        wides+=ex.wides;noBalls+=ex.noBalls;
      }
      const current=h.st(x.name)===h.st(state.bowler?.name);
      return `<tr class="${current?"current-bowler-row":""}"><td>${h.playerLink(x.name)}${current?" <b>*</b>":""}</td>
        <td class="num">${Math.floor(x.legal/6)}.${x.legal%6}</td><td class="num">${x.maidens||0}</td><td class="num">${x.runs}</td>
        <td class="num strong">${x.wickets}</td><td class="num">${noBalls}</td><td class="num">${wides}</td>
        <td class="num">${x.legal?(x.runs/(x.legal/6)).toFixed(2):"0.00"}</td></tr>`;
    }).join("");
    return `<div class="score-table-scroll"><table class="espn-score-table bowling-score-table"><thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>NB</th><th>WD</th><th>Econ</th></tr></thead><tbody>${rows||`<tr><td colspan="8" class="empty-cell">No bowling figures yet.</td></tr>`}</tbody></table></div>`;
  }

  function extrasLine(state){
    const e=state.extras||{};
    const parts=[["Byes",e.byes],["Leg byes",e.legByes],["Wides",e.wides],["No balls",e.noBalls],["Penalty",e.penalty],["Other",e.other]].filter(([,v])=>Number(v)>0);
    return `<div class="innings-summary-row extras-line"><b>Extras</b><span>${Number(e.total||0)}${parts.length?` <small>(${parts.map(([k,v])=>`${k} ${v}`).join(", ")})</small>`:""}</span></div>`;
  }

  function inningsSummary(ctx,state){
    const h=ctx.helpers;
    const bat=Object.values(state.bat).filter(x=>x.seen||x.runs||x.balls);
    const bowl=Object.values(state.bowl);
    const highest=bat.sort((a,b)=>b.runs-a.runs)[0];
    const best=bowl.sort((a,b)=>b.wickets-a.wickets||a.runs-b.runs)[0];
    const boundaries=bat.reduce((n,x)=>n+x.fours+x.sixes,0);
    return `<div class="innings-summary-grid">
      <div><span>Total</span><b>${state.runs}/${state.wickets}</b><small>${state.overs} ov · RR ${state.crr}</small></div>
      <div><span>Highest scorer</span><b>${h.esc(highest?.name||"—")}</b><small>${highest?.runs||0} runs</small></div>
      <div><span>Best bowling</span><b>${h.esc(best?.name||"—")}</b><small>${best?.wickets||0}/${best?.runs||0}</small></div>
      <div><span>Boundaries</span><b>${boundaries}</b><small>${bat.reduce((n,x)=>n+x.fours,0)} fours · ${bat.reduce((n,x)=>n+x.sixes,0)} sixes</small></div>
    </div>`;
  }

  function fallOfWickets(state){
    const list=state.fallOfWickets||[];
    if(!list.length)return "";
    return `<div class="fow-block"><b>Fall of wickets</b><div class="fow-list">${list.map(f=>`<span><strong>${f.wicket}-${f.score}</strong> ${f.batter} <small>${f.over} ov</small></span>`).join("")}</div></div>`;
  }

  function partnerships(state){
    const list=state.partnerships||[];
    if(!list.length)return "";
    return `<div class="partnership-block"><b>Partnerships</b><div class="partnership-list">${list.map(p=>`<span class="${p.current?"current":""}"><strong>${p.runs} (${p.balls})</strong> ${p.batter1} &amp; ${p.batter2} <small>RR ${p.run_rate}</small></span>`).join("")}</div></div>`;
  }

  function commentaryTab(ctx){
    const h=ctx.helpers,m=ctx.m;
    const filters=[["all","All"],["highlights","Highlights"],["overs","Overs"],["wickets","Wickets"],["sixes","Sixes"],["fours","Fours"],["innings1","Innings 1"],["innings2","Innings 2"]];
    const seen=new Set();
    const rows=ctx.prepared.map((d,i)=>{
      const md=h.milestoneDelivery(ctx.prepared,i);
      const newcomers=[d.batsman,d.non_striker].filter(n=>n&&!seen.has(n));
      newcomers.forEach(n=>seen.add(n));
      return {d,md,newcomers};
    }).filter(({d,md})=>filterCommentary(ctx.commentaryFilter,d,md));
    const html=rows.map(({d,md,newcomers})=>h.commentaryHTML(md,newcomers,m.format,d.display_ball)).join("");
    return `<section class="espn-panel commentary-panel"><div class="panel-heading"><h2>Ball-by-ball commentary</h2></div>
      <div class="commentary-filters">${filters.map(([key,label])=>`<button type="button" class="${ctx.commentaryFilter===key?"active":""}" onclick="setCommentaryFilter('${key}')">${label}</button>`).join("")}</div>
      <div class="commentary-list">${html||"<div class='empty'>No commentary matches this filter.</div>"}</div></section>`;
  }

  function filterCommentary(filter,d,md){
    const runs=Number(d.runs_off_bat??d.runs??0);
    if(filter==="highlights")return Number(d.wicket||0)>0||runs===4||runs===6||md.batter_50||md.batter_100||md.bowler_5_wickets;
    if(filter==="overs")return String(d.display_ball||"").endsWith(".1");
    if(filter==="wickets")return Number(d.wicket||0)>0;
    if(filter==="sixes")return runs===6;
    if(filter==="fours")return runs===4;
    if(filter==="innings1")return Number(d.innings||1)===1;
    if(filter==="innings2")return Number(d.innings||1)===2;
    return true;
  }

  function discussionsTab(){
    return `<section class="espn-panel discussions-panel"><div class="panel-heading"><h2>Discussions</h2></div><div class="notice">Match discussions are not available from the current data source.</div></section>`;
  }

  function summaryTab(ctx){
    const h=ctx.helpers,m=ctx.m;
    const states=inningsStates(ctx).filter(x=>x.data.length);
    const bat=states.flatMap(x=>Object.values(x.state.bat).filter(p=>p.seen||p.runs||p.balls).map(p=>({...p,innings:x.innings})));
    const bowl=states.flatMap(x=>Object.values(x.state.bowl).map(p=>({...p,innings:x.innings})));
    const topBat=[...bat].sort((a,b)=>b.runs-a.runs).slice(0,3);
    const topBowl=[...bowl].sort((a,b)=>b.wickets-a.wickets||a.runs-b.runs).slice(0,3);
    const partnerships=states.flatMap(x=>x.state.partnerships||[]).sort((a,b)=>b.runs-a.runs).slice(0,4);
    const events=ctx.prepared.filter(d=>Number(d.wicket||0)>0||Number(d.runs_off_bat??d.runs??0)>=4);
    const playerOfMatch=m.player_of_the_match||m.potm||"";
    return `<section class="summary-grid">
      <article class="espn-panel"><div class="panel-heading"><h2>Match result</h2></div><div class="summary-body"><b>${h.esc(ctx.resultText||m.result||"Match in progress")}</b><p>${h.esc(h.tossSummary(m))}</p><p>${h.esc(m.venue||"Venue TBA")}</p></div></article>
      <article class="espn-panel"><div class="panel-heading"><h2>Player of the Match</h2></div><div class="summary-body">${playerOfMatch?`<b>${h.esc(playerOfMatch)}</b><p>${h.esc(m.player_of_the_match_team||"")}</p>`:"<p>Not awarded in the match data.</p>"}</div></article>
      <article class="espn-panel summary-wide"><div class="panel-heading"><h2>Top batting performances</h2></div><div class="performance-list">${topBat.map(p=>`<div><span>${h.playerLink(p.name)}</span><b>${p.runs} (${p.balls})</b><small>${p.fours} fours · ${p.sixes} sixes</small></div>`).join("")||"<div class='empty'>No batting data yet.</div>"}</div></article>
      <article class="espn-panel summary-wide"><div class="panel-heading"><h2>Best bowling performances</h2></div><div class="performance-list">${topBowl.map(p=>`<div><span>${h.playerLink(p.name)}</span><b>${p.wickets}/${p.runs}</b><small>${p.overs||`${Math.floor(p.legal/6)}.${p.legal%6}`} overs</small></div>`).join("")||"<div class='empty'>No bowling data yet.</div>"}</div></article>
      <article class="espn-panel summary-wide"><div class="panel-heading"><h2>Highest partnerships</h2></div><div class="performance-list">${partnerships.map(p=>`<div><span>${h.esc(p.batter1)} &amp; ${h.esc(p.batter2)}</span><b>${p.runs} (${p.balls})</b><small>RR ${p.run_rate}</small></div>`).join("")||"<div class='empty'>No partnership data yet.</div>"}</div></article>
      <article class="espn-panel summary-wide"><div class="panel-heading"><h2>Important events</h2></div><div class="event-list">${events.slice(-10).map(d=>`<div><b>${h.esc(d.display_ball||"")}</b><span>${h.esc(d.wicket?`${d.dismissed_player||d.batsman||"Batter"} dismissed`:`${d.batsman||"Batter"} scored ${d.runs_off_bat??d.runs??0}`)}</span></div>`).join("")||"<div class='empty'>No important events yet.</div>"}</div></article>
      <article class="espn-panel summary-wide"><div class="panel-heading"><h2>Over-by-over summary</h2></div>${overSummary(ctx)}</article>
    </section>`;
  }

  function overSummary(ctx){
    const h=ctx.helpers;
    const groups={};
    for(const d of ctx.prepared){
      const key=`${d.innings||1}-${String(d.display_ball||"").split(".")[0]}`;
      if(!groups[key])groups[key]={innings:Number(d.innings||1),over:String(d.display_ball||"").split(".")[0],balls:[],runs:0};
      groups[key].balls.push(d);
      groups[key].runs+=Number(d.total_runs??(Number(d.runs_off_bat??d.runs??0)+Number(d.extra_runs||0)));
    }
    return `<div class="over-summary">${Object.values(groups).map(g=>`<div><span>Innings ${g.innings} · Over ${g.over}</span><b>${g.runs} runs</b><div>${g.balls.map(d=>h.ballChip(d)).join("")}</div></div>`).join("")||"<div class='empty'>No overs yet.</div>"}</div>`;
  }

  function matchStatsTab(ctx){
    const h=ctx.helpers;
    const states=inningsStates(ctx).filter(x=>x.data.length);
    const totalRuns=states.reduce((n,x)=>n+x.state.runs,0);
    const totalWickets=states.reduce((n,x)=>n+x.state.wickets,0);
    const allBat=states.flatMap(x=>Object.values(x.state.bat));
    const allBowl=states.flatMap(x=>Object.values(x.state.bowl));
    const fours=allBat.reduce((n,x)=>n+x.fours,0);
    const sixes=allBat.reduce((n,x)=>n+x.sixes,0);
    const extras=states.reduce((n,x)=>n+(x.state.extras?.total||0),0);
    const highest=[...allBat].sort((a,b)=>b.runs-a.runs)[0];
    const best=[...allBowl].sort((a,b)=>b.wickets-a.wickets||a.runs-b.runs)[0];
    const partnerships=states.flatMap(x=>x.state.partnerships||[]);
    const highestPartnership=[...partnerships].sort((a,b)=>b.runs-a.runs)[0];
    const phases=phaseScores(ctx);
    const cards=[
      ["Total runs",totalRuns],["Wickets",totalWickets],["Fours",fours],["Sixes",sixes],["Extras",extras],
      ["Highest score",highest?`${highest.runs} · ${highest.name}`:"—"],
      ["Best bowling",best?`${best.wickets}/${best.runs} · ${best.name}`:"—"],
      ["Highest partnership",highestPartnership?`${highestPartnership.runs} · ${highestPartnership.batter1} & ${highestPartnership.batter2}`:"—"]
    ];
    return `<section class="match-stats-section">
      <div class="stat-card-grid">${cards.map(([label,value])=>`<article class="stat-card"><span>${h.esc(label)}</span><b>${h.esc(value)}</b></article>`).join("")}</div>
      <article class="espn-panel"><div class="panel-heading"><h2>Run-rate comparison</h2></div><div class="run-rate-list">${states.map(x=>`<div><span>Innings ${x.innings} · ${h.esc(x.state.team)}</span><b>${x.state.crr}</b></div>`).join("")||"<div class='empty'>No innings data.</div>"}</div></article>
      <article class="espn-panel"><div class="panel-heading"><h2>Phase scoring</h2></div><div class="phase-chart">${phases.map(p=>`<div><span>${h.esc(p.label)}</span><div class="phase-bar"><i style="width:${p.width}%"></i></div><b>${p.runs} runs</b></div>`).join("")||"<div class='empty'>Phase data is not configured for this format.</div>"}</div></article>
    </section>`;
  }

  function phaseScores(ctx){
    const h=ctx.helpers,m=ctx.m;
    const format=h.careerFormat(m.format);
    const ranges=format==="T20"?[["Powerplay",0,5],["Middle overs",6,14],["Death overs",15,Infinity]]:format==="ODI"?[["Powerplay",0,9],["Middle overs",10,39],["Death overs",40,Infinity]]:[];
    if(!ranges.length)return [];
    const totals=ranges.map(r=>({label:r[0],runs:0}));
    const perInnings={};
    for(const d of ctx.prepared){
      const innings=Number(d.innings||1);
      if(!perInnings[innings])perInnings[innings]=0;
      const isLegal=d.legal_delivery!==undefined?Boolean(d.legal_delivery):h.legalBall(d);
      if(isLegal)perInnings[innings]++;
      const over=Math.floor((perInnings[innings]-1)/6);
      const total=Number(d.total_runs??(Number(d.runs_off_bat??d.runs??0)+Number(d.extra_runs||0)));
      const range=ranges.find(r=>over>=r[1]&&over<=r[2]);
      if(range)totals[ranges.indexOf(range)].runs+=total;
    }
    const max=Math.max(1,...totals.map(x=>x.runs));
    return totals.map(x=>({...x,width:x.runs/max*100}));
  }

  function seriesStatsTab(ctx){
    const h=ctx.helpers;
    const data=seriesStatsData(ctx);
    const tournaments=["All",...new Set(ctx.DATA.live_matches.map(seriesName).filter(Boolean))];
    const formats=["All","Test","ODI","T20"];
    return `<section class="series-stats-section">
      <div class="series-filter">
        <label>Tournament<select onchange="setSeriesFilter('tournament',this.value)">${tournaments.map(v=>`<option ${ctx.seriesTournamentFilter===v?"selected":""}>${h.esc(v)}</option>`).join("")}</select></label>
        <label>Format<select onchange="setSeriesFilter('format',this.value)">${formats.map(v=>`<option ${ctx.seriesFormatFilter===v?"selected":""}>${h.esc(v)}</option>`).join("")}</select></label>
      </div>
      ${data.matches?`<div class="series-stat-grid">
        ${leaderboardCard(h,"Batting · Most runs",data.batting.mostRuns)}
        ${leaderboardCard(h,"Batting · Highest score",data.batting.highestScore)}
        ${leaderboardCard(h,"Batting · Best average",data.batting.bestAverage)}
        ${leaderboardCard(h,"Batting · Best strike rate",data.batting.bestStrike)}
        ${leaderboardCard(h,"Batting · Most fours",data.batting.mostFours)}
        ${leaderboardCard(h,"Batting · Most sixes",data.batting.mostSixes)}
        ${leaderboardCard(h,"Bowling · Most wickets",data.bowling.mostWickets)}
        ${leaderboardCard(h,"Bowling · Best figures",data.bowling.bestFigures)}
        ${leaderboardCard(h,"Bowling · Best economy",data.bowling.bestEconomy)}
        ${leaderboardCard(h,"Bowling · Best average",data.bowling.bestAverage)}
        ${leaderboardCard(h,"Bowling · Best strike rate",data.bowling.bestStrike)}
        ${leaderboardCard(h,"Fielding · Catches",data.fielding.catches)}
        ${leaderboardCard(h,"Fielding · Stumpings",data.fielding.stumpings)}
        ${leaderboardCard(h,"Fielding · Run-outs",data.fielding.runouts)}
        ${leaderboardCard(h,"Player of the Match awards",data.awards)}
      </div>`:`<div class="notice">No completed series data matches these filters.</div>`}
    </section>`;
  }

  function seriesName(m){
    return m.series||m.tournament||m.competition||"";
  }

  function seriesStatsData(ctx){
    const h=ctx.helpers;
    const matches=ctx.DATA.live_matches.filter(m=>{
      const tournament=seriesName(m);
      const format=h.careerFormat(m.format);
      return (ctx.seriesTournamentFilter==="All"||tournament===ctx.seriesTournamentFilter)&&
        (ctx.seriesFormatFilter==="All"||format===ctx.seriesFormatFilter)&&
        (String(m.status||"").toLowerCase()==="completed"||m.player_records_enabled===true||Boolean(m.result||m.winner||m.completed_at));
    });
    if(!matches.length)return {matches:0};
    const batters={},bowlers={},awards={};
    for(const m of matches){
      const count=h.careerFormat(m.format)==="Test"?4:2;
      const matchId=m.match_id||m.id||"";
      for(let innings=1;innings<=count;innings++){
        const data=(m.deliveries||[]).filter(d=>Number(d.innings||1)===innings);
        if(!data.length)continue;
        const state=h.calcMatch(data,m,innings);
        for(const x of Object.values(state.bat)){
          if(!x.seen&&!x.runs&&!x.balls)continue;
          const p=batters[x.name]||(batters[x.name]={name:x.name,runs:0,balls:0,fours:0,sixes:0,highest:0,innings:0,notOut:0,matches:new Set()});
          p.runs+=x.runs;p.balls+=x.balls;p.fours+=x.fours;p.sixes+=x.sixes;p.highest=Math.max(p.highest,x.runs);
          p.innings++;if(!x.out)p.notOut++;p.matches.add(matchId);
        }
        for(const x of Object.values(state.bowl)){
          const p=bowlers[x.name]||(bowlers[x.name]={name:x.name,wickets:0,runs:0,legal:0,innings:0,matches:new Set(),bestWickets:0,bestRuns:0});
          p.wickets+=x.wickets;p.runs+=x.runs;p.legal+=x.legal;p.innings++;p.matches.add(matchId);
          if(x.wickets>p.bestWickets||(x.wickets===p.bestWickets&&x.runs<p.bestRuns))p.bestWickets=x.wickets,p.bestRuns=x.runs;
        }
      }
      const potm=m.player_of_the_match||m.potm;
      if(potm)awards[potm]=(awards[potm]||0)+1;
    }
    const batRows=Object.values(batters).map(p=>({
      ...p,
      average:p.innings-p.notOut?p.runs/(p.innings-p.notOut):p.runs,
      strike:p.balls?p.runs/p.balls*100:0
    }));
    const bowlRows=Object.values(bowlers).map(p=>({
      ...p,
      economy:p.legal?p.runs/(p.legal/6):0,
      average:p.wickets?p.runs/p.wickets:0,
      strike:p.wickets?p.legal/p.wickets:0
    }));
    const fielding=(ctx.DATA.catches||[]).map(x=>({name:x.player,catches:x.total_catches||0,stumpings:x.total_stumpings||0,runouts:x.total_runouts||0}));
    return {
      matches:matches.length,
      batting:{
        mostRuns:sortRows(batRows,"runs","desc"),
        highestScore:sortRows(batRows,"highest","desc"),
        bestAverage:sortRows(batRows,"average","desc"),
        bestStrike:sortRows(batRows.filter(p=>p.balls>=5),"strike","desc"),
        mostFours:sortRows(batRows,"fours","desc"),
        mostSixes:sortRows(batRows,"sixes","desc")
      },
      bowling:{
        mostWickets:sortRows(bowlRows,"wickets","desc"),
        bestFigures:sortRows(bowlRows,"bestWickets","desc"),
        bestEconomy:sortRows(bowlRows.filter(p=>p.legal>=6),"economy","asc"),
        bestAverage:sortRows(bowlRows.filter(p=>p.wickets>0),"average","asc"),
        bestStrike:sortRows(bowlRows.filter(p=>p.wickets>0),"strike","asc")
      },
      fielding:{
        catches:sortRows(fielding,"catches","desc"),
        stumpings:sortRows(fielding,"stumpings","desc"),
        runouts:sortRows(fielding,"runouts","desc")
      },
      awards:Object.entries(awards).map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value)
    };
  }

  function sortRows(rows,key,direction){
    return [...rows].sort((a,b)=>direction==="asc"?Number(a[key])-Number(b[key]):Number(b[key])-Number(a[key])).slice(0,5);
  }

  function leaderboardCard(h,title,rows){
    const valueFor=row=>{
      if(title.includes("Most runs"))return row.runs;
      if(title.includes("Highest score"))return row.highest;
      if(title.includes("Best average"))return Number(row.average||0).toFixed(2);
      if(title.includes("Best strike"))return Number(row.strike||0).toFixed(2);
      if(title.includes("Most fours"))return row.fours;
      if(title.includes("Most sixes"))return row.sixes;
      if(title.includes("Most wickets"))return row.wickets;
      if(title.includes("Best figures"))return `${row.bestWickets}/${row.bestRuns}`;
      if(title.includes("Best economy"))return Number(row.economy||0).toFixed(2);
      if(title.includes("Catches"))return row.catches;
      if(title.includes("Stumpings"))return row.stumpings;
      if(title.includes("Run-outs"))return row.runouts;
      if(title.includes("Player of"))return row.value;
      return "";
    };
    return `<article class="espn-panel leaderboard-card"><div class="panel-heading"><h2>${h.esc(title)}</h2></div><div>${rows.map((r,i)=>`<div><span>${i+1}. ${h.esc(r.name)}</span><b>${h.esc(valueFor(r))}</b></div>`).join("")||"<div class='empty'>No records.</div>"}</div></article>`;
  }

  window.NICA_MATCH_CENTRE={render};
})();
