function createTravel71(){
  "use strict";
  const eps=1e-7, day=1440;
  const modes=["Pěšky","Běh","Na koni","Vozem","Lodí"];
  const states={"Zdravý":1,"Unavený":.75,"Zraněný":.45,"Těžce zraněný":.22};
  const weathers={"Jasno":1,"Déšť":.8,"Sníh":.55,"Bouře":.35,"Mlha":.7};
  const seasons={"Jaro":[360,1140,1],"Léto":[300,1260,1],"Podzim":[420,1080,.95],"Zima":[480,960,.8]};
  const strategies={fast:"Nejrychlejší",short:"Nejkratší",safe:"Nejbezpečnější",quiet:"Nejméně nápadná"};
  const risks={Silnice:[1,5],Stezka:[2,3],Les:[3,1],Hory:[4,2],Bažina:[5,1]};
  const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,Number(n)||0));
  const pad=x=>String(x).padStart(2,"0");
  const time=x=>{const m=Math.round(x);return "Den "+(Math.floor(m/day)+1)+" · "+pad(Math.floor(m%day/60))+":"+pad(m%60)};
  const span=x=>{const m=Math.round(Math.abs(x)),d=Math.floor(m/day),h=Math.floor(m%day/60),r=m%60;
    return [d?d+(d===1?" den":d<5?" dny":" dní"):"",h?h+" h":"",r?r+" min":""].filter(Boolean).join(" ")||"0 min"};
  const num=n=>n.toLocaleString("cs-CZ",{maximumFractionDigits:2});
  const party=(mode="Pěšky")=>({mode,state:"Zdravý",cargo:0,hours:8,sleep:8,rest:15,night:false,speed:100,people:[],extra:0,food:3,water:2,strategy:"fast"});
  const count=p=>Math.max(1,p.people.length+Math.trunc(clamp(p.extra,0,50000)));
  function stepCost(edge,p,env,marks,geo){
    const tag=marks.get(edge.id)||{}, boat=p.mode==="Lodí";
    if(tag.closed||!!tag.water!==boat||!Number.isFinite(edge.km)||edge.km<=0)return null;
    const mode=boat||p.mode==="Běh"?"Pěšky":p.mode;
    const slope=boat?{base:edge.km*6,minutes:edge.km*6,hits:[]}:geo(mode,edge);
    if(!slope||slope.blocked||!Number.isFinite(slope.minutes)||slope.minutes<=0)return null;
    const group=Math.min(states[p.state],...p.people.map(a=>states[a.state]));
    const mass=1-clamp(p.cargo,0,60)/100;
    const pace=(p.mode==="Běh"?1.8:1)*group*mass*weathers[env.weather]*seasons[env.season][2]*
      (clamp(p.speed,25,250)/100)*(1-Math.min(.24,Math.max(0,count(p)-4)*.008));
    const river=Math.max(0,slope.riverDelay||0);
    const minutes=(slope.minutes-river)/pace+river;
    if(!(minutes>0&&Number.isFinite(minutes)))return null;
    const preset=risks[edge.terrain]||[3,3];
    return {edge,minutes,km:edge.km,risk:tag.risk??preset[0],seen:tag.seen??preset[1],
      hits:slope.hits||[],river,boat};
  }
  function network(world,p,env,marks,geo){
    const adj=new Map(world.locations.map(l=>[l.id,[]])), costs=new Map();
    for(const e of world.routes){
      if(!adj.has(e.from)||!adj.has(e.to)||e.from===e.to)continue;
      const c=stepCost(e,p,env,marks,geo);
      if(!c)continue;
      costs.set(e.id,c);
      adj.get(e.from).push({...c,from:e.from,to:e.to});
      adj.get(e.to).push({...c,from:e.to,to:e.from});
    }
    return {adj,costs};
  }
  // Weighted shortest paths. Travel constraints only depend on elapsed moving
  // time and the calendar, so minimizing ideal minutes gives earliest arrival.
  function path(net,from,to,how="fast"){
    if(!net.adj.has(from)||!net.adj.has(to))return null;
    const dist=new Map([[from,0]]),prev=new Map(),heap=[];
    function push(node,value){
      let i=heap.length;
      while(i>0){const parent=(i-1)>>1;if(heap[parent].value<=value)break;heap[i]=heap[parent];i=parent}
      heap[i]={node,value};
    }
    function pop(){
      const top=heap[0],x=heap.pop();
      if(heap.length){let i=0;
        while(2*i+1<heap.length){
          let j=2*i+1;if(j+1<heap.length&&heap[j+1].value<heap[j].value)j++;
          if(heap[j].value>=x.value)break;
          heap[i]=heap[j];i=j;
        }
        heap[i]=x;
      }
      return top;
    }
    push(from,0);
    while(heap.length){
      const {node,value}=pop();
      if(value!==dist.get(node))continue;
      if(node===to){
        const steps=[];
        for(let x=to;x!==from;){const c=prev.get(x);steps.push(c);x=c.from}
        return steps.reverse();
      }
      for(const c of net.adj.get(node)){
        const weight=how==="short"?c.km:how==="safe"?c.km*c.risk:how==="quiet"?c.km*c.seen:c.minutes;
        const d=value+weight;
        if(d<(dist.get(c.to)??Infinity)){dist.set(c.to,d);prev.set(c.to,c);push(c.to,d)}
      }
    }
    return null;
  }
  function route(net,from,to,how,via){
    if(!via||via===from||via===to)return path(net,from,to,how);
    const first=path(net,from,via,how),second=path(net,via,to,how);
    return first&&second?[...first,...second]:null;
  }
  function supply(p,duration){
    const size=count(p),days=Math.max(1,Math.ceil((duration-eps)/day));
    return {days,size,food:Math.max(0,days*size-p.food),water:Math.max(0,days*size-p.water)};
  }
  const clock=t=>t%day;
  // Distance inside an edge always measures from the atlas edge's original
  // start, so walkers going in opposite directions share one coordinate.
  function schedule(steps,start,p,env,origin){
    if(!steps||!Number.isFinite(start)||start<0)return null;
    const [rise,set]=seasons[env.season],budget=clamp(p.hours,1,16)*60;
    const sleep=clamp(p.sleep,4,14)*60,rest=clamp(p.rest,0,90);
    let at=start,distance=0,active=0,since=0,moving=0,cycle=null;
    const parts=[],legs=[];
    for(const c of steps){
      const initial=at,lead=distance,sign=c.from===c.edge.from?1:-1;
      let done=0;
      function emit(mins,km,kind){
        if(!Number.isFinite(mins)||mins<=eps||parts.length>30000||at-start>day*3650)
          throw Error("Tento přesun přesahuje limit výpočtu. Rozděl ho do kratších úseků.");
        const pos=sign>0?done:c.km-done;
        parts.push({begin:at,end:at+mins,kind,road:c.edge.id,edge:c.edge,from:c.from,to:c.to,
          d:distance,km,position:pos,finish:pos+sign*km});
        distance+=km;done+=km;at+=mins;
        if(Math.abs(at-Math.round(at))<eps)at=Math.round(at);
      }
      while(c.km-done>eps){
        const now=clock(at),dark=now<rise||now>=set;
        if(active>=budget-eps){
          let until=Math.max(at+sleep,cycle+day);
          if(!p.night){
            const m=clock(until);if(m<rise||m>=set)until+=m<rise?rise-m:day-m+rise;
          }
          emit(until-at,0,"Tábor a spánek");cycle=null;active=since=0;continue;
        }
        if(!p.night&&dark){
          let wait=now<rise?rise-now:day-now+rise;
          if(cycle!==null&&wait<sleep)wait=sleep;
          emit(wait,0,cycle===null?"Čekání na světlo":"Noční odpočinek");
          cycle=null;active=since=0;continue;
        }
        if(cycle===null)cycle=at;
        if(since>=120-eps){
          since=0;
          if(rest){emit(!p.night?Math.min(rest,set-now):rest,0,"Přestávka");continue}
        }
        const untilLight=now<rise?rise-now:now<set?set-now:day-now+rise;
        const tired=active>=240-eps;
        const speed=c.km/c.minutes*(dark ? .72 : 1)*(tired ? (p.mode==="Běh" ? .65 : .86) : 1);
        const delta=Math.min((c.km-done)/speed,budget-active,120-since,untilLight,tired?Infinity:240-active);
        const km=Math.min(c.km-done,delta*speed);
        emit(delta,km,[p.mode,dark?"noc":"",tired?"únava":""].filter(Boolean).join(" · "));
        moving+=delta;since+=delta;active+=delta;
      }
      legs.push({...c,begin:initial,end:at,d:lead});
    }
    return {start,end:at,origin,goal:steps.at(-1)?.to||origin,parts,legs,km:distance,moving,
      pause:at-start-moving,duration:at-start,stock:supply(p,at-start)};
  }

  function locate(part,t){
    const f=part.end===part.begin?0:clamp((t-part.begin)/(part.end-part.begin),0,1);
    const pos=part.position+(part.finish-part.position)*f;
    return {road:part.road,position:pos,d:part.d+part.km*f,kind:part.kind,edge:part.edge,
      node:part.node||(pos<eps?part.edge.from:pos>=part.edge.km-eps?part.edge.to:"")};
  }
  function waitAt(plan,until){
    return {begin:plan.end,end:Math.max(plan.end,until),node:plan.goal,position:0,finish:0,d:plan.km,km:0,kind:"Čekání na místě"};
  }
  function position(plan,at){
    if(!plan||at<plan.start-eps)return null;
    if(at>=plan.end-eps)return {...locate(waitAt(plan,at),at),kind:"V cíli"};
    let i=0,j=plan.parts.length-1;
    while(i<j){const k=(i+j)>>1;if(at<plan.parts[k].end)j=k;else i=k+1}
    return locate(plan.parts[i],at);
  }
  // Sweep synchronized time intervals, including breaks and endpoint contacts.
  // Never extrapolate a meeting past the first party's arrival.
  function intercept(a,b){
    if(!a||!b||b.start>a.end+eps)return null;
    const left=[...a.parts,waitAt(a,a.end)],right=[...b.parts,waitAt(b,a.end)];
    for(let i=0,j=0;i<left.length&&j<right.length;){
      const x=left[i],y=right[j],lo=Math.max(x.begin,y.begin),hi=Math.min(x.end,y.end);
      if(hi>=lo-eps){
        const same=x.road&&x.road===y.road;
        const meet=t=>{
          const u=locate(x,t),v=locate(y,t);
          if(!(u.node&&u.node===v.node)&&!(same&&Math.abs(u.position-v.position)<eps))return null;
          return {at:t,a:u,b:v,goal:Math.abs(t-a.end)<eps,wait:y.node&&t>b.end+eps,
            resting:!x.km&&t>x.begin+eps,opposite:same&&x.from!==y.from&&!!x.km&&!!y.km};
        };
        let hit=meet(lo);
        if(!hit&&same&&hi>lo+eps){
          const dx=locate(x,lo).position-locate(y,lo).position,dy=locate(x,hi).position-locate(y,hi).position;
          if(dx*dy<0)hit=meet(lo+(hi-lo)*dx/(dx-dy));
        }
        hit=hit||meet(hi);
        if(hit)return hit;
      }
      if(x.end<=y.end)i++;
      if(y.end<=x.end)j++;
    }
    return null;
  }
  function trip({world,env,marks,geo,a,b,from,to,via,start,hunt,delay,seek,strike,method}){
    if(!from||!to||from===to)return {error:"Zvol dvě různá místa."};
    const net=network(world,a,env,marks,geo);
    const options={},plans=new Map();
    for(const how of Object.keys(strategies)){
      const steps=route(net,from,to,how,via);
      if(!steps)return {error:a.mode==="Lodí"?"Označ splavné úseky v Podmínkách cest. Loď využívá jen je.":"Chybí průchozí cesta. Prověř mezizastávku, jezera a uzavírky."};
      const key=JSON.stringify(steps.map(c=>[c.edge.id,c.from]));
      if(!plans.has(key))plans.set(key,schedule(steps,start,a,env,from));
      options[how]=plans.get(key);
    }
    const result={options,main:options[a.strategy]};
    if(!hunt)return result;
    const other=network(world,b,env,marks,geo);
    const follow=method==="follow",origin=follow?from:seek||from,goal=follow?to:strike||to;
    let chase;
    if(follow){
      chase=[];
      for(const leg of result.main.legs){
        const c=other.costs.get(leg.edge.id);
        if(!c){result.noPath=true;return result}
        chase.push({...c,from:leg.from,to:leg.to});
      }
    }else chase=path(other,origin,goal,b.strategy);
    if(!chase){result.noPath=true;return result}
    result.other=schedule(chase,start+delay,b,env,origin);
    result.hit=intercept(result.main,result.other);
    result.variants=[];
    for(const lead of [delay-30,delay+30,delay+60]){
      if(lead<0||lead>525600)continue;
      const variant=schedule(chase,start+lead,b,env,origin);
      const h=intercept(result.main,variant);
      result.variants.push({lead,at:h?.at,km:h?.a.d,goal:h?.goal});
    }
    return result;
  }
  const instant=m=>m&&m.day>0&&Number.isInteger(m.minute)?(m.day-1)*day+m.minute:null;
  function warnings(plan,p,moments,deadline){
    const result=[],selected=new Set(p.people.map(x=>x.id));
    if(!plan)return result;
    if(deadline!==null&&Math.round(plan.end)>deadline)
      result.push("Do následující scény chybí "+span(Math.round(plan.end)-deadline)+".");
    for(const m of moments){
      const t=instant(m);
      if(t===null||!m.placeId||!m.cast.some(id=>selected.has(id))||t>plan.end+eps||t+(m.duration||0)<plan.start-eps)continue;
      if(t===Math.round(plan.end)&&m.placeId===plan.goal)continue;
      const lo=Math.max(t,plan.start),hi=Math.min(t+(m.duration||0),plan.end);
      if(position(plan,lo)?.node!==m.placeId||position(plan,hi)?.node!==m.placeId||
        (hi>lo&&plan.parts.some(part=>part.km>eps&&part.end>lo+eps&&part.begin<hi-eps)))
        result.push("Možný střet s událostí „"+m.title+"“ ("+time(t)+", "+m.place+").");
    }
    if(plan.stock.food||plan.stock.water)result.push("Na celý přesun doplň "+[
      plan.stock.food?plan.stock.food+" denních dávek jídla":"",
      plan.stock.water?plan.stock.water+" denních dávek vody":""].filter(Boolean).join(" a ")+".");
    return result;
  }
  return {party,modes,states,weathers,seasons,strategies,risks,trip,path,network,stepCost,schedule,position,intercept,
    warnings,instant,count,time,span,num,clamp,day};
}

function TravelPanel71({React:R,book,update,goChapter,from,to,ratio,terrain,readTimeline,addEvent,editRoutes,atlas,landscape,api:T}){
  const h=R.createElement,world=book.world,places=world.locations;
  const {num,time,span,clamp,instant}=T;
  const make=()=>({
    from,to,via:"",day:1,clock:"07:00",season:"Jaro",weather:"Jasno",a:T.party(),b:T.party("Na koni"),
    marks:new Map(),hunt:false,delay:60,method:"follow",seek:"",strike:"",depart:"",arrive:"",chapter:"",
    point:"arrival",flash:false
  });
  const [s,set]=R.useState(make),[cursor,move]=R.useState(null),[notice,notify]=R.useState(""),[page,paginate]=R.useState(1);
  function patch(data){set(v=>({...v,...data}));move(null);notify("");paginate(1)}
  const byId=R.useMemo(()=>new Map(places.map(p=>[p.id,p])),[places]);
  const name=id=>byId.get(id)?.name||"Bez názvu";
  const people=R.useMemo(()=>new Map(book.characters.map(c=>[c.id,c.name||"Beze jména"])),[book.characters]);
  const moments=R.useMemo(()=>readTimeline(book).moments.filter(m=>m.origin==="entry"&&byId.has(m.placeId)),[book,byId]);
  const timed=moments.filter(m=>instant(m)!==null);
  const event=id=>timed.find(m=>m.id===id);
  const depart=event(s.depart),arrive=event(s.arrive);
  const start=depart?instant(depart)+(depart.duration||0):(Number(s.day)-1)*1440+Number(s.clock.slice(0,2))*60+Number(s.clock.slice(3,5));
  const deadline=instant(arrive),origin=depart?.placeId||s.from,goal=arrive?.placeId||s.to;
  const active=p=>({...p,people:p.people.filter(person=>people.has(person.id))});
  const first=active(s.a),second=active(s.b);
  const geo=R.useMemo(()=>{
    const maps=new Map();
    return (mode,edge)=>{
      if(!maps.has(mode))maps.set(mode,terrain(world,"",ratio,{mode,weather:"Jasno",condition:"Zdravý",hours:8,by:"Čas"}));
      return maps.get(mode).effect(edge)
    };
  },[world,ratio]);
  const calc=R.useMemo(()=>{
    if((s.hunt&&s.delay==="")||[first,...s.hunt?[second]:[]].some(p=>[p.rest,p.food,p.water,p.extra,p.hours,p.cargo,p.sleep,p.speed].includes("")||p.speed<25||p.sleep<4||p.hours<1))return {error:"Doplň číselné údaje ve skupině. Nejnižší tempo je 25 %, spánek 4 h a pohyb 1 h."};
    if(!depart&&(!s.clock||!s.day||start<0))return {error:"Doplň den a čas odchodu."};
    if(s.depart&&!depart||s.arrive&&!arrive)return {error:"Vybraná událost se změnila. Vyber ji znovu."};
    if(s.hunt&&first.people.some(p=>second.people.some(q=>q.id===p.id)))return {error:"Stejná postava nemůže být v obou skupinách."};
    try{return T.trip({...s,world,geo,env:s,from:origin,to:goal,start,delay:Number(s.delay),a:first,b:second})}
    catch(e){return {error:e.message||"Cestu nelze vyhodnotit."}}
  },[world,s,geo,people,depart,arrive]);
  const {main,other,hit}=calc;
  const field=(title,control)=>h("label",null,h("span",null,title),control);
  const select=(title,value,choices,onChange,disabled=false)=>field(title,h("select",{value,disabled,onChange:e=>onChange(e.target.value)},
    choices.map(pair=>{const [key,label]=Array.isArray(pair)?pair:[pair,pair];return h("option",{value:key,key},label)})));
  const number=(title,value,min,max,onChange)=>field(title,h("input",{type:"number",min,max,step:1,value,
    onChange:e=>onChange(e.target.value===""?"":Math.round(clamp(e.target.value,0,max))),
    onBlur:()=>{if(value===""||value<min)onChange(min)}}));
  const button=(title,click,style="secondary",props={})=>h("button",{type:"button",className:style,onClick:click,...props},title);
  const check=(title,value,fn)=>h("label",{className:"te71-check"},h("input",{type:"checkbox",checked:value,onChange:e=>fn(e.target.checked)}),title);
  const grid=(...children)=>h("div",{className:"te71-grid"},...children);
  const row=(...children)=>h("div",{className:"te71-row"},...children);
  const fold=(title,...children)=>h("details",null,h("summary",null,title),h("div",{className:"te71-inside"},...children));
  const card=(title,...children)=>h("section",{className:"te71-card"},h("h3",null,title),...children);
  const note=(...children)=>h("small",null,...children);
  const shell=(...children)=>h("div",{className:"te71"},...children);
  const title=h("header",null,h("div",null,h("small",null,"CP71  /  TRAVEL & MOVEMENT ENGINE"),h("h2",null,"Cesty a pronásledování")),
    row(button("Upravit cesty",editRoutes),button("Zpět do atlasu",atlas)));
  if(places.length<2||!world.routes.length)return shell(title,card("Naplánuj první přesun",
    h("p",null,"V mapě knihy vytvoř dvě místa a v Cestování je propoj cestou. Zadej délku a terén. Pak tu můžeš vybrat postavy i jejich pronásledovatele."),
    row(button("Otevřít Cestování",editRoutes,"primary"))));
  const options=places.map(p=>[p.id,name(p.id)]);
  const events=[["","Zadat ručně"],...timed.map(m=>[m.id,time(instant(m))+" · "+m.title+" · "+name(m.placeId)])];
  const strategy=Object.entries(T.strategies);
  const itinerary=plan=>[name(plan.origin),...plan.legs.map(l=>name(l.to))].join(" → ");
  const where=pos=>!pos?"Ještě nevyrazili":pos.node?name(pos.node):name(pos.edge.from)+" → "+name(pos.edge.to)+" · "+num(pos.position)+" km od začátku úseku";
  const names=p=>p.people.map(x=>people.get(x.id)).join(", ")||"Bez přiřazených postav";
  const startBlock=card("Trasa a čas",
    grid(select("Odkud",origin,options,v=>patch({from:v,via:""}),!!depart),
      select("Kam",goal,options,v=>patch({to:v,via:""}),!!arrive)),
    select("Povinná zastávka",s.via,[["","Bez zastávky"],...options.filter(([id])=>id!==origin&&id!==goal)],v=>patch({via:v})),
    depart?row(h("b",null,"Odchod · "+time(start)),button("Zadat ručně",()=>patch({depart:""}),"link")):grid(number("Den příběhu",s.day,1,99999999,v=>patch({day:v,depart:""})),
      field("Čas odchodu",h("input",{type:"time",value:s.clock,onChange:e=>patch({clock:e.target.value,depart:""})}))),
    fold("Propojit s dějem"+(depart||arrive?" · aktivní":""),
      timed.length?select("Vyrazit po události",s.depart,events,v=>patch({depart:v,via:""})):note("Na časové ose doplň k událostem den, přesný čas a místo z atlasu."),
      timed.length?select("Dorazit do události",s.arrive,events,v=>patch({arrive:v,via:""})):null,
      depart&&note("Odchod "+time(start)+(depart.duration===null?" · Délka události chybí, počítám od jejího začátku.":"")),
      ...[depart,arrive===depart?null:arrive].filter(Boolean).map(m=>button("Otevřít kapitolu · "+m.keynote,()=>goChapter(m.chapterId,m.source),"link",{key:m.id}))),
    grid(select("Roční období",s.season,Object.keys(T.seasons),season=>patch({season})),
      select("Počasí",s.weather,Object.keys(T.weathers),weather=>patch({weather}))));
  function team(key,p){
    const change=data=>patch({[key]:{...p,...data}});
    const alter=(id,data)=>change({people:p.people.map(a=>a.id===id?{...a,...data}:a)});
    const used=new Set([...first.people,...s.hunt?second.people:[]].map(q=>q.id));
    const left=[...people].filter(([id])=>!used.has(id));
    const n=(text,k,min,max)=>number(text,p[k],min,max,v=>change({[k]:v}));
    return h("div",{className:"te71-team"},
      grid(select("Přesun",p.mode,T.modes,mode=>change({mode})),
        select("Stav skupiny",p.state,Object.keys(T.states),state=>change({state}))),
      key==="a"||s.method==="block"?select("Volba trasy",p.strategy,strategy,strategy=>change({strategy})):null,
      people.size?select("Přidat postavu z knihy","",[["",left.length?"Vyber postavu…":"Všechny postavy jsou přiřazené"],...left],
        id=>id&&change({people:[...p.people,{id,state:"Zdravý"}]})):note("Postavy můžeš přiřadit po založení v knize."),
      p.people.map(q=>h("div",{className:"te71-person",key:q.id},
        select(people.get(q.id),q.state,Object.keys(T.states),state=>alter(q.id,{state})),
        button("×",()=>change({people:p.people.filter(v=>v.id!==q.id)}),"secondary",{"aria-label":"Odebrat "+people.get(q.id)}))),
      grid(n("Hodin pohybu", "hours",1,16),n("Další lidé","extra",0,50000)),
      check("Pokračovat i za tmy",p.night,night=>change({night})),
      fold("Tempo, odpočinek a zásoby",
        grid(n("Tempo v %","speed",25,250),n("Zpomalení nákladem v %","cargo",0,60),
          n("Spánek min. v hodinách","sleep",4,14),n("Pauza po 2 h v minutách","rest",0,90),
          n("Jídlo · denní dávky","food",0,999999),n("Voda · denní dávky","water",0,999999)),
        note("Počet osob ve skupině · "+T.count(p)+". Každá potřebuje denní dávku jídla a vody na každých započatých 24 h. Nedostatek hlásím bez zastavení výpočtu.")));
  }
  const pursuers=card("Pronásledování",
    check("Přidat pronásledovatele",s.hunt,hunt=>patch({hunt})),
    s.hunt&&select("Taktika",s.method,[["follow","Ve stopách skupiny"],["block","Nadběhnout nebo vyčkat"]],method=>patch({method})),
    s.hunt&&number("Náskok první skupiny v minutách",s.delay,0,525600,delay=>patch({delay})),
    s.hunt&&s.method==="block"&&grid(select("Vyrážejí z",s.seek,[["","Stejný start"],...options],seek=>patch({seek})),
      select("Čekat v",s.strike,[["","Cíl skupiny"],...options],strike=>patch({strike}))),
    s.hunt&&s.method==="block"&&note("Na místě vyčkají do příchodu první skupiny. Pro léčku přímo na místě zvol stejný začátek i konec."),
    s.hunt&&team("b",second),
    other&&fold("Co změní jiný náskok?",...calc.variants.map(v=>button(
      "Náskok "+span(v.lead)+" · "+(v.at==null?"Uniknou":(v.goal?"V cíli ":"Setkání ")+time(v.at)+" · "+num(v.km)+" km"),
      ()=>patch({delay:v.lead}),"secondary",{key:v.lead}))));
  const conditions=fold("Podmínky cest · "+s.marks.size+" úprav",
    note("Změny platí jen pro výpočet. Riziko a nápadnost se sčítají podle délky úseku. Hodnota 1 je nejnižší. Loď využije jen označené vodní úseky."),
    ...world.routes.map(e=>{
      const tag=s.marks.get(e.id)||{},defaults=T.risks[e.terrain]||[3,3];
      const mark=data=>{const marks=new Map(s.marks);marks.set(e.id,{...tag,...data});patch({marks})};
      return h("div",{key:e.id,className:"te71-road"},h("strong",null,name(e.from)+" ↔ "+name(e.to)),
        note(e.terrain+" · "+num(e.km)+" km"),
        row(check("Uzavřeno",!!tag.closed,closed=>mark({closed})),check("Vodní cesta",!!tag.water,water=>mark({water}))),
        grid(select("Riziko",tag.risk??defaults[0],[1,2,3,4,5],x=>mark({risk:+x})),
          select("Nápadnost",tag.seen??defaults[1],[1,2,3,4,5],x=>mark({seen:+x}))))
    }),button("Obnovit podmínky",()=>patch({marks:new Map()})));

  function mapCard(){
    const at=clamp(cursor??hit?.at??main.end,start,main.end);
    const bends=new Map((world.atlas67?.paths||[]).filter(r=>!r.sheet).map(r=>[r.routeId,r.points]));
    const points=e=>[byId.get(e.from),...(bends.get(e.id)||[]),byId.get(e.to)];
    const spot=p=>{
      if(p.node)return byId.get(p.node);
      const path=points(p.edge);
      const sizes=path.slice(1).map((v,i)=>Math.hypot(v.x-path[i].x,(v.y-path[i].y)*ratio));
      let d=sizes.reduce((u,v)=>u+v,0)*p.position/p.edge.km;
      for(let i=0;i<sizes.length;i++){
        const w=sizes[i];if(d<=w&&w>0){const f=d/w;return {x:path[i].x*(1-f)+path[i+1].x*f,y:path[i].y*(1-f)+path[i+1].y*f}}
        d-=w;
      }
      return path.at(-1);
    };
    const markers=[T.position(main,at),T.position(other,at)];
    const captions=["A · Skupina","B · Stíhání"];
    const tracks=(plan,i)=>plan?.legs.map((l,j)=>h("polyline",{key:i+"-"+j,points:points(l.edge).map(p=>p.x+","+p.y).join(" "),
      fill:"none",stroke:i?"#ac3b1b":"#0b5b54",strokeWidth:i?3:5,strokeDasharray:i?"6 5":undefined,vectorEffect:"non-scaling-stroke"}));
    const overlap=hit&&Math.abs(hit.at-at)<.001;
    const loc=p=>({left:"clamp(16px,"+p.x+"%,100% - 16px)",top:"clamp(16px,"+p.y+"%,100% - 16px)"});
    return card("Pohyb na mapě",
      h("div",{className:"te71-map",style:{aspectRatio:"1 / "+clamp(ratio,.45,1.3)},"aria-hidden":true},
        world.map?.startsWith("data:image/")?h("img",{alt:"",src:world.map}):landscape,
        h("svg",{viewBox:"0 0 100 100",preserveAspectRatio:"none",className:"te71-layer"},
          tracks(main,0),tracks(other,1),
          [...new Set([origin,goal,...main.legs.map(l=>l.to),...other?[other.origin,...other.legs.map(l=>l.to)]:[]])].map(id=>{
            const p=byId.get(id);return h("circle",{key:id,cx:p.x,cy:p.y,r:1,fill:"#fff9df",stroke:"#163831",strokeWidth:1.5,vectorEffect:"non-scaling-stroke"})
          })),
        markers.map((p,i)=>p&&!(i&&overlap)&&h("b",{key:i,className:overlap?"both":i?"second":"first",style:loc(spot(p))},overlap?"AB":i?"B":"A"))),
      field(time(at),h("input",{type:"range","aria-label":"Čas na mapě",min:0,max:main.duration,step:"any",value:at-start,onChange:e=>move(start+Number(e.target.value))})),
      row(button("Odchod",()=>move(start)),other&&other.start<=main.end&&button("Start stíhání",()=>move(other.start)),
        hit&&button("Setkání",()=>move(hit.at)),button("Cíl",()=>move(main.end))),
      markers.map((p,i)=>(!i||other)&&h("div",{className:"te71-caption",key:i},h("strong",null,captions[i]),
        h("span",null,where(p)),p&&note(p.kind+" · "+num(p.d)+" km"))),
      note("Posuvník ukazuje plán až k cíli, i pokud se skupiny potkají dřív. Průsečík čar bez společného místa v atlasu se za setkání nepovažuje."));
  }
  function details(plan,label){
    const limit=page*60;
    return fold(label+" · "+time(plan.end)+" · "+span(plan.duration),
      h("strong",null,itinerary(plan)),
      note("Čistý pohyb "+span(plan.moving)+" · Odpočinek a čekání "+span(plan.pause)+" · "+num(plan.km)+" km"),
      ...plan.legs.slice(0,limit).map((l,i)=>h("div",{key:i,className:"te71-leg"},
        h("b",null,name(l.from)+" → "+name(l.to)),
        note(time(l.begin)+" – "+time(l.end)+" · "+num(l.km)+" km · "+(l.boat?"Voda":l.edge.terrain)),
        l.hits.length>0&&note(l.hits.map(x=>x.name||x.kind).join(", ")+(l.river?" · přechody řek +"+span(l.river):"")))),
      h("strong",null,"Rozpis pohybu a zastávek"),
      ...plan.parts.slice(0,limit).map((v,i)=>h("div",{className:"te71-part",key:"p"+i},
        h("span",null,time(v.begin)+" · "+span(v.end-v.begin)),h("b",null,v.kind),note(num(v.d)+" → "+num(v.d+v.km)+" km"))),
      plan.parts.length>limit&&button("Dalších 60 úseků",()=>paginate(x=>x+1)));
  }
  function summary(){
    const meeting=hit&&(hit.goal?"Setkání v cíli":hit.resting?"Dostižení při zastávce":hit.wait?"Léčka na trase":hit.opposite?"Setkání v protisměru":"Dostižení na cestě");
    const result=!s.hunt?"Příchod skupiny":calc.noPath?"Stíhající nemají průchod":meeting||"Do cíle je nedostihnou";
    const when=hit?.at??main.end;
    return h("section",{className:"te71-summary","aria-live":"polite"},
      h("div",null,h("small",null,result),h("strong",null,time(when)),
        hit?h("span",null,where(hit.a)+" · po "+num(hit.a.d)+" km"):h("span",null,itinerary(main))),
      h("div",null,h("small",null,"Celá cesta · "+num(main.km)+" km"),h("strong",null,span(main.duration)),h("span",null,"V cíli "+time(main.end))),
      h("div",null,h("small",null,"Pohyb a přestávky"),h("strong",null,span(main.moving)),h("span",null,"Odpočinek a čekání "+span(main.pause))),
      other&&h("p",null,"Pronásledovatelé vyrazí "+time(other.start)+" a na určené místo dorazí "+time(other.end)+". "+
        (hit?"Po "+span(hit.at-other.start)+" od začátku stíhání jsou na stejném místě. O výsledku rozhoduješ ty.":
        other.goal===goal?"Rozdíl v cíli je "+span(other.end-main.end)+".":"Jejich trasy se ve stejný okamžik nepotkají.")));
  }
  function advice(){
    const issues=T.warnings(main,first,moments,deadline);
    if(other)issues.push(...T.warnings(other,second,moments,null).map(m=>"Pronásledovatelé · "+m));
    if(calc.noPath)issues.push("Zkontroluj způsob přesunu obou skupin a dostupnost cest. Výsledek stíhání nelze určit.");
    if(hit&&!hit.goal)issues.push("Po setkání zbývá "+num(main.km-hit.a.d)+" km. Dojde ke střetu, nebo jedna skupina projde bez povšimnutí?");
    return card("Aurelius · Kontrola děje",
      deadline!==null&&Math.round(main.end)<=deadline&&h("b",null,"Rezerva před událostí · "+span(deadline-main.end)),
      issues.length?h("ul",null,issues.map((m,i)=>h("li",{key:i},m))):h("p",null,"Pro tento plán jsem nenašel rozpor v zadaných údajích."),
      note("Porovnávám vybrané postavy s událostmi, které mají čas a místo v atlasu. Takových událostí je "+timed.length+". Odhad pohybu nezaručuje, že se skupiny spatří."));
  }
  function alternatives(){
    return card("Porovnat trasy",h("div",{className:"te71-grid"},
      strategy.map(([key,label])=>{
        const plan=calc.options[key];
        const sum=k=>num(plan.legs.reduce((v,l)=>v+l.km*l[k],0));
        return h("button",{key,type:"button","aria-pressed":key===first.strategy,onClick:()=>patch({a:{...first,strategy:key}})},
          h("b",null,label),h("span",null,num(plan.km)+" km · "+span(plan.duration)),note(itinerary(plan)),
          note("Riziko "+sum("risk")+" · Nápadnost "+sum("seen")));
      })),note("Při jediné možné trase budou všechny varianty shodné. Hodnocení jednotlivých úseků změníš v Podmínkách cest."));
  }
  function save(){
    const chapter=book.chapters.find(c=>c.id===s.chapter)||book.chapters.find(c=>c.id===arrive?.chapterId)||book.chapters[0];
    const meeting=s.point==="hit"&&hit;
    const pos=meeting?hit.a:s.point==="departure"?{node:origin}:{node:goal};
    const m=Math.round(meeting?hit.at:s.point==="departure"?start:main.end);
    const title=(meeting?"Setkání":s.point==="departure"?"Odchod":"Příchod")+" · "+where(pos);
    const info=[itinerary(main),names(first)+" · "+first.mode+" · "+s.season+" · "+s.weather,
      time(start)+" → "+time(main.end)+" · "+num(main.km)+" km · "+span(main.duration),
      meeting?"Dostižení po "+num(hit.a.d)+" km. Druhá skupina · "+names(second)+" · "+second.mode:""].filter(Boolean).join("\n");
    const put=()=>{
      if(!chapter)return;
      const data={chapterId:chapter.id,day:Math.floor(m/1440)+1,minute:m%1440,duration:0,source:null,flashback:s.flash,
        title:title.slice(0,160),detail:info.slice(0,3000),placeId:pos.node||"",location:pos.node?"":where(pos).slice(0,160),
        cast:[...first.people,...meeting?second.people:[]].map(p=>p.id)};
      try{
        const timeline=addEvent(book,data);
        update({timeline},"Cesta · "+data.title,true);
        notify("Událost přidána do časové osy.");
      }catch(e){notify(e.message||"Událost nelze přidat.")}
    };
    return fold("Zapsat do časové osy",
      note("Návrh zůstane mimo kánon, dokud ho sám nepřidáš. Uloží se pouze vybraný bod a stručný popis trasy. Text kapitoly se nezmění."),
      grid(select("Bod cesty",meeting?"hit":s.point==="departure"?"departure":"arrival",
        [["departure","Odchod"],...hit?[["hit","Setkání"]]:[],["arrival","Příchod"]],point=>patch({point})),
        select("Kapitola",chapter?.id||"",book.chapters.map((c,i)=>[c.id,c.title||"Kapitola "+(i+1)]),chapter=>patch({chapter}))),
      check("Retrospektiva",s.flash,flash=>patch({flash})),
      h("b",null,time(m)+" · "+title),h("p",{className:"te71-pre"},info),
      button("Schválit a přidat událost",put,"primary",{disabled:!chapter}),notice&&h("p",{role:"status"},notice));
  }
  return shell(title,main?summary():h("p",{className:"te71-warning",role:"alert"},calc.error),
    h("div",{className:"te71-layout"},
      h("div",{className:"te71-column"},startBlock,card("První skupina",team("a",first)),pursuers,conditions),
      h("div",{className:"te71-column"},main&&mapCard(),main&&advice(),main&&save(),main&&alternatives(),
        main&&details(main,"Rozpis první skupiny"),other&&details(other,"Rozpis stíhání"),
        fold("Jak výpočet funguje",
          h("p",null,"Jde o autorský model. Pěšky počítám na silnici 4,5 km/h, na koni 7, vozem 3,5, při běhu 8,1 a lodí 10 km/h na vodě. Krajinu čtu z hlavní mapy. Zdržení u řek rozpočítám na úsek. Loď použije pouze ručně označenou vodní cestu."),
          h("p",null,"Tempo omezuje nejslabší člen. U skupin nad čtyři lidi zohledňuji velikost. Po 4 hodinách pohybu klesá rychlost o 14 %, při běhu o 35 %. Tma ubírá 28 %. Po vyčerpání hodin pohybu začne další směna nejdřív za 24 hodin od začátku poslední. Při cestě jen za světla se odpočívá i přes noc."),
          h("p",null,"Světlo v této sezóně · "+T.seasons[s.season].slice(0,2).map(x=>time(x).split(" · ")[1]).join(" – ")+". Časy zaokrouhluji na minuty. Změny podmínek jsou dočasné. Po odchodu ze záložky zůstávají v knize pouze schválené události.")))));
}

const TravelAPI71 = createTravel71();
export { TravelAPI71, TravelPanel71 };
