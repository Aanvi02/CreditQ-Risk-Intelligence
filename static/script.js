"use strict";
const $ = id => document.getElementById(id);
const state = { page: "assessment", prediction: null, input: null, globalLoading: false, metricsLoading: false };
const pages = { overview:"Overview", assessment:"Risk assessment", explainability:"Explainability", analytics:"Model analytics", simulator:"Scenario simulator" };
const numericFields = ["person_age","person_income","person_emp_length","loan_amnt","loan_int_rate","cb_person_cred_hist_length"];
const example = {person_age:30,person_income:60000,person_home_ownership:"RENT",person_emp_length:5,loan_intent:"EDUCATION",loan_grade:"B",loan_amnt:10000,loan_int_rate:12.5,cb_person_default_on_file:"N",cb_person_cred_hist_length:6};
const featureLabels = {person_age:"Age",person_income:"Annual income",person_home_ownership:"Home ownership",person_emp_length:"Employment length",loan_intent:"Loan purpose",loan_grade:"Loan grade",loan_amnt:"Loan amount",loan_int_rate:"Interest rate",loan_percent_income:"Loan-to-income ratio",cb_person_default_on_file:"Previous default",cb_person_cred_hist_length:"Credit history length"};
const number = v => typeof v === "number" && Number.isFinite(v);
const pct = v => number(v) ? (v*100).toFixed(1)+"%" : "—";
const clamp = v => Math.max(0,Math.min(100,v));
function toast(msg, type="info", ms=3500) {
  const root=$("toast-root"); if(!root) return;
  const t=node("div","toast "+type,msg); root.append(t);
  requestAnimationFrame(()=>t.classList.add("show"));
  setTimeout(()=>{t.classList.remove("show");setTimeout(()=>t.remove(),300);},ms);
}
function skeletonRows(target, n) {
  target.replaceChildren();
  for(let i=0;i<n;i++){const r=node("div","skeleton-row");r.append(node("span","skeleton sk-line"),node("span","skeleton sk-bar"));target.append(r);}
}
function riskLevel(p, t) {
  if(p>=t) return {cls:"high",label:"High risk zone"};
  if(p>=t*0.6) return {cls:"medium",label:"Watch zone"};
  return {cls:"low",label:"Low risk zone"};
}
function applyTheme(t) {
  document.documentElement.dataset.theme=t;
  $("theme-toggle").textContent=t==="dark"?"\u2600":"\u263e";
  const m=document.querySelector('meta[name="theme-color"]'); if(m) m.content=t==="dark"?"#0b1620":"#142b40";
}
function node(tag, cls, value) {
  const el=document.createElement(tag); if(cls) el.className=cls; if(value!==undefined) el.textContent=value; return el;
}
async function request(path, options={}, timeout=30000) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const result=await fetch(path,{...options,signal:controller.signal});
    if(!result.ok){
      const body=await result.json().catch(()=>null);
      let message=body?.detail;
      if(Array.isArray(message)) message=message.map(e=>((e.loc||[]).filter(x=>x!=="body").join(".")||"Input")+": "+(e.msg||"Invalid value")).join("; ");
      const err=new Error(typeof message==="string"?message:"Request failed (HTTP "+result.status+").");
      err.status=result.status; throw err;
    }
    return await result.json();
  }catch(e){
    if(e.name==="AbortError") throw new Error("Request timed out. Please try again.");
    if(e instanceof TypeError) throw new Error("Cannot reach the backend. Check that FastAPI is running.");
    throw e;
  }finally{clearTimeout(timer);}
}
async function health() {

  $("connection-dot").className = "status-dot";

  $("connection-label").textContent = "Connecting...";

  $("overview-status").textContent = "Checking...";

  try {

    const data = await request(
      "/api/health",
      {},
      15000
    );

    if (data.status !== "healthy") {
      throw new Error("Model service is unavailable.");
    }

    state.health = data;

    $("connection-dot").className = "status-dot good";

    $("connection-label").textContent = "Backend connected";

    $("overview-status").textContent = "Online";

    if (
      number(data.threshold) &&
      data.threshold >= 0 &&
      data.threshold <= 1
    ) {

      $("threshold-kpi").textContent = pct(
        data.threshold
      );

      $("threshold-caption").textContent =
        "Validation-optimized threshold";
    }

  } catch (error) {

    state.health = null;

    $("connection-dot").className = "status-dot bad";

    $("connection-label").textContent =
      "Backend unavailable";

    $("overview-status").textContent =
      "Offline";

    $("threshold-kpi").textContent = "—";

    $("threshold-caption").textContent =
      "Model unavailable";

    toast(
      error.message || "Unable to connect to backend.",
      "error",
      5000
    );
  }
}
function setPage(page, updateHash=true){
  if(!pages[page]) page="assessment";
  state.page=page;
  Object.keys(pages).forEach(name=>{$("page-"+name).hidden=name!==page;});
  document.querySelectorAll("[data-page]").forEach(btn=>{const active=btn.dataset.page===page;btn.classList.toggle("active",active);if(active)btn.setAttribute("aria-current","page");else btn.removeAttribute("aria-current");});
  $("breadcrumb").textContent=pages[page]; document.title=pages[page]+" | CreditQ";
  if(updateHash && location.hash!=="#"+page) history.pushState(null,"","#"+page);
  window.scrollTo(0,0);
  if(page==="explainability") {loadGlobal(); renderLatest();}
  if(page==="analytics") loadMetrics();
  if(page==="simulator") setupSimulator();
}
function setExample(values=example) {
  for(const [key,value] of Object.entries(values)){
    const field=$("assessment-form").elements.namedItem(key); if(field)field.value=value??"";
  }
  showError($("form-error"),"");
}
function readInput(){
  const data=Object.fromEntries(new FormData($("assessment-form")));
  numericFields.forEach(key=>{data[key]=data[key]===""?null:Number(data[key]);});
  return data;
}
function showError(el,msg){
  el.hidden=!msg; el.textContent=msg||"";
}
function setLoading(button,isLoading,normalText,loadingText="Please wait…"){
  button.disabled=isLoading; button.textContent=isLoading?loadingText:normalText;
}
function formatFeature(name){
  const clean=String(name).replace(/^.*?__/,"");
  if(featureLabels[clean])return featureLabels[clean];
  const prefix=Object.keys(featureLabels).sort((a,b)=>b.length-a.length).find(k=>clean.startsWith(k+"_"));
  if(prefix)return featureLabels[prefix]+": "+clean.slice(prefix.length+1).replaceAll("_"," ");
  return clean.replaceAll("_"," ");
}
function localChart(target,contributions,maxRows=8){
  target.replaceChildren();
  const rows=(Array.isArray(contributions)?contributions:[]).filter(r=>number(r.contribution)).sort((a,b)=>Math.abs(b.contribution)-Math.abs(a.contribution)).slice(0,maxRows);
  if(!rows.length){target.append(node("p","muted","No feature contributions returned."));return;}
  const max=Math.max(...rows.map(r=>Math.abs(r.contribution)),0.000001);
  let idx=0; const pending=[];
  for(const row of rows){
    const wrap=node("div","shap-row"),heading=node("div","shap-heading");
    heading.append(node("span","shap-name",formatFeature(row.feature)),node("strong","", (row.contribution>0?"+":"")+row.contribution.toFixed(3)));
    const track=node("div","diverging"),bar=node("span",row.contribution>=0?"positive":"negative");
    const width=Math.abs(row.contribution)/max*50;
    const finalLeft=(row.contribution>=0?50:50-width);
    bar.style.width="0%";bar.style.left="50%";bar.style.transitionDelay=(idx++*70)+"ms";
    pending.push(()=>{bar.style.width=width+"%";bar.style.left=finalLeft+"%";});
    track.setAttribute("aria-hidden","true");track.append(bar);wrap.append(heading,track);target.append(wrap);
  }
  requestAnimationFrame(()=>requestAnimationFrame(()=>pending.forEach(f=>f())));
}
function clearPrediction(){
  state.prediction=null;state.input=null;
  $("prediction-empty").hidden=false;$("prediction-result").hidden=true;$("drivers-empty").hidden=false;$("drivers-result").hidden=true;
  const h=state.health&&number(state.health.threshold)?state.health.threshold:null;
  $("threshold-kpi").textContent=h===null?"—":pct(h);$("threshold-caption").textContent=h===null?"Returned on inference":"Validation-optimized threshold";
  renderLatest();setupSimulator();
}
function validatePrediction(data){
  if(!number(data.class_1_probability)||data.class_1_probability<0||data.class_1_probability>1||!number(data.threshold)||data.threshold<0||data.threshold>1||![0,1].includes(data.predicted_class))
    throw new Error("The backend returned an unexpected prediction format.");
}
async function predict(input){
  const result=await request("/api/predict",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
  validatePrediction(result);return result;
}
function animateGauge(p, t) {
  const fill = $("gauge-fill"), marker = $("gauge-threshold"), out = $("probability-value");
  fill.style.strokeDasharray = "0 100";
  marker.style.transform = "rotate(0deg)";
  requestAnimationFrame(() => requestAnimationFrame(() => {
    fill.style.strokeDasharray = clamp(p * 100) + " 100";
    marker.style.transform = "rotate(" + clamp(t * 100) * 1.8 + "deg)";
  }));
  const start = performance.now(), dur = 900;
  (function tick(now) {
    const k = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - k, 3);
    out.textContent = pct(p * e);
    if (k < 1) requestAnimationFrame(tick);
  })(start);
}
function renderPrediction(data){
  $("prediction-empty").hidden=true;$("prediction-result").hidden=false;
  $("drivers-empty").hidden=true;$("drivers-result").hidden=false;
  const cls=data.predicted_class;
  const badge=$("class-badge");badge.className="tag"+(cls===1?" risk":"");badge.textContent="Predicted class "+cls;
  $("calibration-label").textContent=data.calibrated===true?"Calibrated":data.calibrated===false?"Not calibrated":"Calibration unreported";
  animateGauge(data.class_1_probability,data.threshold);
  const lvl=riskLevel(data.class_1_probability,data.threshold);
  const pill=$("risk-pill");pill.className="risk-pill "+lvl.cls;pill.textContent=lvl.label;
  $("threshold-result").textContent="Threshold "+pct(data.threshold);
  $("threshold-kpi").textContent=pct(data.threshold);
  $("threshold-caption").textContent="Current model decision cutoff";
  $("predicted-class").textContent=String(cls);
  $("prediction-model").textContent=data.model||"XGBoost";
  $("prediction-note").textContent=data.calibrated===false?"Uncalibrated model score. This is not a verified real-world probability or an approval decision.":"Prototype output; do not use for real lending decisions.";
  localChart($("local-chart"),data.shap_contributions);
  renderLatest();
}
function renderLatest(){
  const target=$("latest-drivers");target.replaceChildren();
  if(!state.prediction){target.append(node("p","muted","Run an assessment to see its local explanations."));return;}
  target.append(node("p","muted","Latest predicted class: "+state.prediction.predicted_class+" · Class 1 score: "+pct(state.prediction.class_1_probability)));
  localChart(target,state.prediction.shap_contributions,10);
}
$("assessment-form").addEventListener("submit",async event=>{
  event.preventDefault();showError($("form-error"),"");
  const input=readInput();
  if(input.person_emp_length!==null&&input.person_emp_length>input.person_age){showError($("form-error"),"Employment length cannot exceed age.");return;}
  if(input.cb_person_cred_hist_length>input.person_age){showError($("form-error"),"Credit history length cannot exceed age.");return;}
  setLoading($("analyze-btn"),true,"Analyze risk →","Analyzing…");
  clearPrediction(); // Never present a stale result as a new assessment.
  $("drivers-empty").hidden=true;skeletonRows($("drivers-skeleton"),6);$("drivers-skeleton").hidden=false;
  try{const data=await predict(input);state.prediction=data;state.input={...input};renderPrediction(data);toast("Assessment complete","success");}
  catch(e){showError($("form-error"),e.message);toast(e.message,"error",5000);}
  finally{setLoading($("analyze-btn"),false,"Analyze risk →");$("drivers-skeleton").hidden=true;if(!state.prediction)$("drivers-empty").hidden=false;}
});
$("example-btn").addEventListener("click",()=>{setExample();clearPrediction();toast("Sample loaded");});
$("reset-btn").addEventListener("click",()=>{setExample();clearPrediction();toast("Form reset");});
$("try-scenario").addEventListener("click",()=>setPage("simulator"));
async function loadGlobal(){
  if(state.globalLoading)return;
  state.globalLoading=true;$("refresh-global").disabled=true;
  const desc=$("global-description"),chart=$("global-chart");desc.textContent="Loading reference sample explanations…";skeletonRows(chart,6);
  try{
    const data=await request("/api/global-importance",{},90000);
    const rows=(Array.isArray(data.features)?data.features:[]).filter(r=>number(r.importance)&&r.importance>=0).sort((a,b)=>b.importance-a.importance).slice(0,10);
    if(!rows.length)throw new Error("No global feature importance values were returned.");
    desc.textContent="Mean absolute contribution"+(number(data.sample_size)?" · "+data.sample_size+" reference records":"");
    const max=Math.max(...rows.map(r=>r.importance),0.000001);
    chart.replaceChildren();let gi=0;const gp=[];
    for(const row of rows){
      const wrap=node("div","shap-row"), heading=node("div","shap-heading");
      heading.append(node("span","shap-name",formatFeature(row.feature)),node("strong","",row.importance.toFixed(3)));
      const track=node("div","global-track"),bar=node("div","global-fill");bar.style.width="0%";bar.style.transitionDelay=(gi++*60)+"ms";gp.push(()=>{bar.style.width=clamp(row.importance/max*100)+"%";});track.setAttribute("aria-hidden","true");track.append(bar);wrap.append(heading,track);chart.append(wrap);
    }
    requestAnimationFrame(()=>requestAnimationFrame(()=>gp.forEach(f=>f())));
  }catch(e){chart.replaceChildren();desc.textContent=e.status===404?"Global importance endpoint is not connected yet.":e.message;}
  finally{state.globalLoading=false;$("refresh-global").disabled=false;}
}
$("refresh-global").addEventListener("click",loadGlobal);
const metricAliases = {
  roc_auc: ["roc_auc", "ROC_AUC", "auc"],
  pr_auc: ["pr_auc", "average_precision", "ap"],
  f1: ["f1", "f1_score"],
  recall: ["recall"],
  precision: ["precision"],
  accuracy: ["accuracy"],
  brier: ["brier_score", "brier"]
};
const metricLabels = {
  roc_auc: "ROC-AUC", pr_auc: "PR-AUC", f1: "F1-score", recall: "Recall",
  precision: "Precision", accuracy: "Accuracy", brier: "Brier score"
};
const metricHints = {
  roc_auc: "Ranking quality", pr_auc: "Precision vs recall", f1: "Precision and recall balance",
  recall: "Share of class 1 caught", precision: "Share of flags that were right",
  accuracy: "Overall correct", brier: "Probability error (lower is better)"
};

function getMetric(m, key) {
  const k = metricAliases[key].find(a => number(m && m[a]));
  return k ? m[k] : null;
}
function prettyModel(name) {
  const n = String(name || "Model");
  if (/xgb|xgboost/i.test(n)) return "XGBoost";
  if (/logistic/i.test(n)) return "Logistic Regression";
  if (/forest/i.test(n)) return "Random Forest";
  return n.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
}
function extractModels(data) {
  const src = data.models || data.model_comparison || data.comparison;
  const out = [];
  if (src && typeof src === "object") {
    const entries = Array.isArray(src)
      ? src.map(m => [m.name || m.model, m.test_metrics || m.metrics || m])
      : Object.entries(src).map(([k, v]) => [k, (v && (v.test_metrics || v.metrics)) || v]);
    for (const [name, m] of entries) out.push({ name: prettyModel(name), m: m || {} });
  } else {
    out.push({
      name: prettyModel(data.model || "XGBoost"),
      m: data.test_metrics || data.holdout_metrics || data.metrics || data
    });
  }
  out.sort((a, b) => (/xgb/i.test(b.name) ? 1 : 0) - (/xgb/i.test(a.name) ? 1 : 0));
  return out;
}
function analyticsCard(title, desc) {
  const c = node("article", "analytics-card"), h = node("div", "analytics-card-head");
  h.append(node("h2", "", title));
  if (desc) h.append(node("p", "", desc));
  c.append(h);
  return c;
}
function f3(v) { return v.toFixed(3); }

function renderAnalytics(grid, data) {
  grid.replaceChildren();
  const models = extractModels(data);
  const shown = models.slice(0, 2);
  const main = models[0], other = models[1] || null, mm = main.m;

  /* 1. Summary stats */
  const summaryKeys = ["roc_auc", "pr_auc", "f1", "recall"].filter(k => getMetric(mm, k) !== null);
  if (summaryKeys.length) {
    const wrap = node("div", "analytics-summary");
    summaryKeys.forEach((k, i) => {
      const v = getMetric(mm, k);
      const card = node("article", "analytics-stat" + (i === 0 ? " featured" : ""));
      const top = node("div", "analytics-stat-top");
      top.append(node("span", "", metricLabels[k]));
      let caption = metricHints[k];
      if (other) {
        const ov = getMetric(other.m, k);
        if (ov !== null) {
          const d = v - ov;
          top.append(node("span", "analytics-delta " + (d >= 0 ? "gain" : "loss"), (d >= 0 ? "+" : "") + d.toFixed(3)));
          caption += " \u00b7 vs " + other.name;
        }
      }
      card.append(top, node("strong", "analytics-value", f3(v)), node("p", "", caption));
      wrap.append(card);
    });
    grid.append(wrap);
  }

  /* 2. Row one: model comparison + threshold */
  const row1 = node("div", "analytics-columns");

  const cmpKeys = ["roc_auc", "pr_auc", "f1", "recall", "precision", "accuracy"]
    .filter(k => shown.some(x => getMetric(x.m, k) !== null));
  if (cmpKeys.length) {
    const c = analyticsCard(shown.length > 1 ? "Model comparison" : "Model metrics", "Higher is better on every metric shown.");
    const legend = node("div", "analytics-legend");
    shown.forEach((x, i) => {
      const s = node("span"); s.append(node("i", i === 0 ? "xgb" : "lr"), document.createTextNode(x.name)); legend.append(s);
    });
    c.append(legend);
    cmpKeys.forEach(k => {
      const g = node("div", "analytics-comparison");
      g.append(node("span", "analytics-comparison-label", metricLabels[k]));
      shown.forEach((x, i) => {
        const v = getMetric(x.m, k); if (v === null) return;
        const r = node("div", "analytics-bar-row"), t = node("div", "analytics-bar-track");
        const bar = node("div", "analytics-bar " + (i === 0 ? "xgb" : "lr"));
        bar.style.width = clamp(v * 100) + "%"; t.append(bar); r.append(t, node("b", "", f3(v))); g.append(r);
      });
      c.append(g);
    });
    const axis = node("div", "analytics-axis");
    axis.append(node("span", "", "0.0"), node("span", "", "0.5"), node("span", "", "1.0"));
    c.append(axis);
    row1.append(c);
  }

  const th = (data.threshold && typeof data.threshold === "object") ? data.threshold : (data.threshold_analysis || data.thresholds || {});
  const optimized = [th.optimized, th.optimized_threshold, th.selected, th.best, number(data.threshold) ? data.threshold : null, state.health && state.health.threshold].find(number);
  const dflt = [th.default, th.default_threshold].find(number);
  if (number(optimized)) {
    const c = analyticsCard("Decision threshold", "The cutoff above which the model predicts class 1.");
    const pair = node("div", "analytics-threshold-pair");
    if (number(dflt)) {
      const d = node("div", "analytics-threshold-value"); d.append(node("span", "", "Default"), node("strong", "", pct(dflt))); pair.append(d);
    }
    const o = node("div", "analytics-threshold-value emphasis"); o.append(node("span", "", "Optimized"), node("strong", "", pct(optimized))); pair.append(o);
    c.append(pair);
    const scale = node("div", "analytics-threshold-scale");
    if (number(dflt)) { const m1 = node("i", "default-marker"); m1.style.left = clamp(dflt * 100) + "%"; scale.append(m1); }
    const m2 = node("i", "optimized-marker"); m2.style.left = clamp(optimized * 100) + "%"; scale.append(m2);
    c.append(scale);
    const labels = node("div", "analytics-scale-labels");
    labels.append(node("span", "", "0%"), node("span", "", "50%"), node("span", "", "100%"));
    c.append(labels);
    const f1d = [th.default_f1, th.f1_default].find(number), f1o = [th.optimized_f1, th.f1_optimized].find(number);
    if (number(f1d) && number(f1o)) {
      c.append(node("h3", "analytics-subheading", "F1 at each threshold"));
      [["Default", f1d, "lr"], ["Optimized", f1o, "xgb"]].forEach(([name, v, cls]) => {
        const r = node("div", "analytics-threshold-f1"), t = node("div", "analytics-bar-track");
        const bar = node("div", "analytics-bar " + cls); bar.style.width = clamp(v * 100) + "%"; t.append(bar);
        r.append(node("span", "", name), t, node("b", "", f3(v))); c.append(r);
      });
      const d = f1o - f1d, note = node("div", "analytics-threshold-note");
      note.append(node("strong", "", (d >= 0 ? "+" : "") + d.toFixed(3) + " F1"), node("span", "", "Change from tuning the threshold on the validation set"));
      c.append(note);
    }
    row1.append(c);
  }
  if (row1.children.length) grid.append(row1);

  /* 3. Row two: confusion matrix + dataset split */
  const row2 = node("div", "analytics-columns");

  const cm = mm.confusion_matrix || data.confusion_matrix;
  if (Array.isArray(cm) && cm.length === 2 && cm.every(r => Array.isArray(r) && r.length === 2 && r.every(number))) {
    const c = analyticsCard("Confusion matrix", "How predictions compare with actual outcomes.");
    const table = node("table", "analytics-matrix"), head = node("tr");
    head.append(node("th", "", ""), node("th", "", "Predicted 0"), node("th", "", "Predicted 1"));
    table.append(head);
    [["Actual 0", cm[0][0], "True negative", cm[0][1], "False positive"], ["Actual 1", cm[1][0], "False negative", cm[1][1], "True positive"]].forEach(([label, a, an, b, bn], i) => {
      const tr = node("tr"); tr.append(node("th", "", label));
      [[a, an, i === 0 ? "matrix-correct" : "matrix-error"], [b, bn, i === 0 ? "matrix-error" : "matrix-correct"]].forEach(([n, name, cls]) => {
        const td = node("td", cls); td.append(node("strong", "", n.toLocaleString()), node("span", "", name)); tr.append(td);
      });
      table.append(tr);
    });
    c.append(table, node("p", "analytics-matrix-note", "Green cells are correct predictions. Orange cells are errors."));
    row2.append(c);
  }

  const ds = data.dataset || data.split || data.splits || data.dataset_split || {};
  const splits = [
    ["train", "Train", ["train", "train_size", "train_rows"]],
    ["validation", "Validation", ["validation", "val", "validation_size", "val_size"]],
    ["test", "Test", ["test", "test_size", "test_rows"]]
  ].map(([cls, label, keys]) => { const k = keys.find(x => number(ds[x])); return k ? { cls, label, n: ds[k] } : null; }).filter(Boolean);
  if (splits.length) {
    const total = splits.reduce((s, x) => s + x.n, 0);
    const c = analyticsCard("Dataset split", "Records used at each stage.");
    c.append(node("strong", "analytics-dataset-count", total.toLocaleString()), node("p", "analytics-dataset-label", "records across splits"));
    const bar = node("div", "analytics-split");
    splits.forEach(x => { const s = node("span", x.cls); s.style.flex = String(x.n); bar.append(s); });
    c.append(bar);
    splits.forEach(x => {
      const r = node("div", "analytics-split-row"), nm = node("span", "analytics-split-name");
      nm.append(node("i", x.cls), document.createTextNode(x.label));
      r.append(nm, node("span", "", x.n.toLocaleString()), node("span", "", total ? Math.round(x.n / total * 100) + "%" : "\u2014"));
      c.append(r);
    });
    row2.append(c);
  }
  if (row2.children.length) grid.append(row2);

  /* 4. Secondary metrics strip */
  const secondary = ["accuracy", "precision", "recall", "f1", "brier"].filter(k => !summaryKeys.includes(k) && getMetric(mm, k) !== null).slice(0, 4);
  if (secondary.length) {
    const strip = node("div", "analytics-secondary-metrics");
    secondary.forEach(k => { const d = node("div"); d.append(node("span", "", metricLabels[k]), node("strong", "", f3(getMetric(mm, k)))); strip.append(d); });
    grid.append(strip);
  }
}

async function loadMetrics() {

  if (state.metricsLoading) return;

  state.metricsLoading = true;

  $("refresh-metrics").disabled = true;

  const status = $("metrics-status");

  const grid = $("metrics-grid");

  status.textContent = "Loading evaluation report...";

  skeletonRows(grid, 4);

  try {

    const report = await request("/api/metrics");

    const models = {};

    if (report.test_metrics) {

      models["XGBoost"] = report.test_metrics;
    }

    if (report.baseline_test_metrics) {

      models["Logistic Regression"] =
        report.baseline_test_metrics;
    }

    const data = {

      ...report,

      models: Object.keys(models).length
        ? models
        : report.models,

      threshold_analysis: {

        ...report.threshold_analysis,

        default_threshold:
          report.default_threshold_metrics?.threshold,

        optimized_threshold:
          report.threshold,

        default_f1:
          report.default_threshold_metrics?.f1,

        optimized_f1:
          report.test_metrics?.f1
      },

      dataset_split: {

        train:
          report.train_records,

        validation:
          report.validation_records,

        test:
          report.test_records
      }
    };

    renderAnalytics(grid, data);

    status.textContent = grid.children.length

      ? `${report.test_records?.toLocaleString() || "Internal"} test records · Validation-based threshold · Uncalibrated model`

      : "The endpoint did not return recognized metrics.";

  } catch (error) {

    grid.replaceChildren();

    status.textContent = error.status === 404

      ? "Evaluation report endpoint is not connected yet."

      : error.message;

  } finally {

    state.metricsLoading = false;

    $("refresh-metrics").disabled = false;
  }
}
function setupSimulator(){
  const ready=!!state.input && !!state.prediction;
  ["sim-income","sim-loan","sim-submit"].forEach(id=>$(id).disabled=!ready);
  const base=$("sim-baseline");base.replaceChildren();showError($("sim-error"),"");
  const out=$("sim-output");out.className="empty";out.replaceChildren(node("strong","","No comparison yet"),node("p","","After an assessment, adjust the two inputs and compare."));
  if(!ready){base.textContent="Run a risk assessment first.";$("sim-income").value="";$("sim-loan").value="";return;}
  base.append(node("strong","","Latest assessment"),node("span","","Annual income: "+state.input.person_income.toLocaleString()),node("span","","Loan amount: "+state.input.loan_amnt.toLocaleString()),node("span","","Class 1 score: "+pct(state.prediction.class_1_probability)));
  $("sim-income").value=state.input.person_income;$("sim-loan").value=state.input.loan_amnt;
}
function renderComparison(base,alt){
  const out=$("sim-output");out.className="";out.replaceChildren();
  for(const [label,data] of [["Baseline",base],["Alternative",alt]]){
    const box=node("div","sim-output-card");box.append(node("p","muted",label),node("strong","",pct(data.class_1_probability)));
    const track=node("div","global-track"),fill=node("div","global-fill");fill.style.width=clamp(data.class_1_probability*100)+"%";track.setAttribute("aria-hidden","true");track.append(fill);box.append(track,node("small","","Class "+data.predicted_class+" · threshold "+pct(data.threshold)));out.append(box);
  }
  const delta=(alt.class_1_probability-base.class_1_probability)*100;
  out.append(node("p","sim-delta","Difference: "+(delta>0?"+":"")+delta.toFixed(1)+" percentage points"),node("p","note","Sensitivity of the model output to hypothetical changes. This is not a causal estimate or a real credit decision."));
}
$("sim-form").addEventListener("submit",async event=>{
  event.preventDefault();if(!state.input||!state.prediction)return;
  const base=state.prediction,originalInput=state.input;
  const altInput={...originalInput,person_income:Number($("sim-income").value),loan_amnt:Number($("sim-loan").value)};
  showError($("sim-error"),"");setLoading($("sim-submit"),true,"Compare predictions →","Comparing…");
  try{const alt=await predict(altInput);if(state.input===originalInput)renderComparison(base,alt);}
  catch(e){showError($("sim-error"),e.message);}
  finally{setLoading($("sim-submit"),false,"Compare predictions →");$("sim-submit").disabled=!state.input;}
});
document.querySelectorAll("[data-page],[data-go]").forEach(el=>el.addEventListener("click",()=>setPage(el.dataset.page||el.dataset.go)));
window.addEventListener("hashchange",()=>setPage(location.hash.slice(1),false));
window.addEventListener("popstate",()=>setPage(location.hash.slice(1),false));
$("theme-toggle").addEventListener("click",()=>{const n=document.documentElement.dataset.theme==="dark"?"light":"dark";applyTheme(n);try{localStorage.setItem("creditq-theme",n);}catch(e){}});
applyTheme(document.documentElement.dataset.theme==="dark"?"dark":"light");
setPage(location.hash.slice(1)||"assessment",false);
health();