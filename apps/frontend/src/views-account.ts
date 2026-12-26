import { html, t } from './i18n.js';
/* 账号中心、积分商店、订阅与升级套餐界面（对齐 Pavo 实测文案，mock 驱动） */
import { M, S } from './store.js';
import { badge, credits, esc } from './format.js';
import { API } from './api.js';

  function pt(title: string, sub = '', actions = '') {
    return html`<div class="panel-title"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ''}</div><div class="panel-actions">${actions || ''}</div></div>`;
  }

  const plans = [
    { name: 'BASIC', price: '¥ 859', unit: '/year', origin: '¥948', off: '35.9% off', monthly: '1,500', flash: '+600 s', parallel: '8', speed: '≈375 videos/mo' },
    { name: 'STANDARD', price: '¥ 1999', unit: '/year', origin: '¥2388', off: '12.8% off', monthly: '4,000', flash: '+1,500 s', parallel: '12', speed: '≈1000 videos/mo' },
    { name: 'PREMIER', price: '¥ 6999', unit: '/year', origin: '¥8988', off: '22.2% off', monthly: '15,000', flash: '+3,000 s', parallel: '30', speed: '≈3750 videos/mo' },
    { name: 'ULTRA', price: '¥ 9999', unit: '/year', origin: '¥15588', off: '35.9% off', monthly: '28,000', flash: '+5,000 s', parallel: '50', speed: '≈7000 videos/mo' },
  ];
  const perks = [
    'No brand watermark, ready for commercial use',
    'Access all creative effects &amp; advanced marketing templates',
    'Multi-scenario creative Agent · Unlimited use of creative Skills',
    '3D Preview Stage · AI script writing · Script planning and smart storyboarding',
    'Character development and scene design · Multimodal subject library',
    'Video Editing · Access all canvas tools',
  ];

  /* ============ Upgrade · 四档套餐（对应 top-upgrade） ============ */
  function renderUpgrade() {
    const cycle = S().upgradeCycle || 'Annually';
    return html`<div class="page">
      ${pt(t('Upgrade'), t('按年 / 季 / 月切换，所有档位均含无水印商用、创意技能与画布工具'), html`<span class="badge badge-accent">当前余额 ${credits().toLocaleString()} 积分</span>`)}
      <div class="tabs-bar"><div class="seg">${['Annually', 'Every Quarter', 'Monthly'].map((c) => `<button class="seg-item${cycle === c ? ' data-active' : ''}" data-action="upgrade-cycle" data-value="${c}">${c}${c === 'Annually' ? ' · 35.9% off' : c === 'Every Quarter' ? ' · 12.8% off' : ' · 7.7% off'}</button>`).join('')}</div></div>
      <div class="plan-grid">${plans.map((p, i) => `<article class="card plan-card${i === 2 ? ' recommended' : ''}"><div class="row"><h3 style="font-size:16px">${p.name}</h3>${i === 2 ? badge('Recommended', 'accent') : ''}<span class="plan-off num">${p.off}</span></div>
        <div class="plan-price"><b class="num">${p.price}</b><span class="muted small">${p.unit}</span><span class="plan-origin num">${p.origin}</span></div>
        <div class="plan-meta small"><span>Monthly Credits <b class="num">${p.monthly}</b></span><span>Flash Boost Pack <b class="num">${p.flash}</b></span><span>1 credit = ¥${['0.0477', '0.0416', '0.0389', '0.0298'][i]} | ${p.speed}</span></div>
        <button class="btn ${i === 2 ? 'btn-primary' : 'btn-ghost'} btn-sm" style="width:100%;margin:14px 0" data-action="toast" data-value="mock 环境不执行真实订阅：${p.name}">Upgrade now</button>
        <div class="small muted">Effective Immediately · Member models can process ${p.parallel} tasks in parallel</div>
        <ul class="plan-perks">${perks.map((x) => html`<li>${x}</li>`).join('')}</ul></article>`).join('')}</div>
      <div class="notice-bar" style="margin-top:18px">纯前端演示：套餐价格、权益与折扣按 Pavo 实测页面还原，不触发真实支付。</div>
    </div>`;
  }

  /* ============ Credit Store（对应 top-credit-store / deep-credit-*） ============ */
  const generalPacks = [
    { name: 'Daily Creation', credits: '1,500', price: '¥ 50', desc: 'General Credits, Used for All Model Generation' },
    { name: 'Heavy Creation', credits: '2,000', price: '¥ 100', desc: 'General Credits, Used for All Model Generation' },
    { name: 'Carefree Work', credits: '3,000', price: '¥ 135', desc: 'General Credits, Used for All Model Generation' },
    { name: 'Bestseller', credits: '5,000', price: '¥ 200', desc: 'General Credits, Used for All Model Generation' },
  ];
  const agnesPacks = [
    { name: 'Taste Pack', credits: '1,200', price: '¥ 56', origin: '¥119', valid: '30 days', tag: '' },
    { name: 'Advanced Pack', credits: '1,600', price: '¥ 70', origin: '¥154', valid: '30 days', tag: '' },
    { name: 'Professional Pack', credits: '3,000', price: '¥ 126', origin: '¥280', valid: '30 days', tag: 'Recommended' },
    { name: 'Flagship Pack', credits: '6,000', price: '¥ 210', origin: '¥581', valid: '60 days', tag: 'Great Value' },
  ];

  const flashPacks = [
    { name: 'Light Experience', amount: '600', unit: 'seconds', price: '¥49', origin: '¥95', tag: 'Special Offer', desc: 'Flash Model Exclusive Boost Pack, Fast Video Generation', valid: '30 days' },
    { name: 'Daily Creation', amount: '800', unit: 'seconds', price: '¥56', origin: '¥69', tag: 'Hot Sale', desc: 'Flash Model Exclusive Boost Pack, Fast Video Generation', valid: '30 days' },
    { name: 'High-frequency Creation', amount: '1,500', unit: 'seconds', price: '¥91', origin: '¥266', tag: 'Save Now', desc: 'Flash Model Exclusive Boost Pack, Fast Video Generation', valid: '30 days' },
    { name: 'Work Reserve', amount: '3,000', unit: 'seconds', price: '¥140', origin: '¥525', tag: 'Great Value Pack', desc: 'Flash Model Exclusive Boost Pack, Fast Video Generation', valid: '60 days' },
  ];

  function creditCard(p: Record<string, any>, highlight = false) {
    return `<article class="credit-card${highlight ? ' highlight' : ''}"><div class="row"><h3>${esc(p.name)}</h3>${p.tag ? html`<span class="credit-tag">${esc(p.tag)}</span>` : ''}</div>
      <div class="credit-amount num">${esc(p.amount || p.credits)} <small>${esc(p.unit || 'Credits')}</small></div>
      <p class="muted small">${esc(p.desc)}</p>
      <div class="credit-price"><b class="num">${esc(p.price)}</b>${p.origin ? html`<span class="plan-origin num">${esc(p.origin)}</span>` : ''}</div>
      <button class="btn btn-white btn-sm" style="width:100%" data-action="toast" data-value="mock 环境不执行真实购买">Buy Now</button>
      <p class="credit-valid small muted">No Purchase Limit · ${p.valid ? `Credits valid for ${esc(p.valid)}` : 'Credits valid permanently'}</p></article>`;
  }

  function renderCreditStore() {
    const tab = S().creditStoreTab || 'flash';
    const tabs = [['flash', '⚡ Flash Acceleration Pack'], ['general', '✦ General Credit Pack'], ['agnes', '◈ Agnes Model Exclusive Credits']];
    return html`<div class="credit-store-page">
      <div class="credit-tabs">${tabs.map(([k, label]) => `<button class="credit-tab${tab === k ? ' active' : ''}" data-action="credit-tab" data-value="${k}">${label}</button>`).join('')}
        <button class="icon-btn" data-action="credit-page" data-value="home" aria-label="关闭">✕</button></div>
      <div class="credit-banner"><div><h2>Seedance 2.5 flash Model Officially Launched ✨</h2><p>Top up credits as needed, choose the best plan for you</p></div>
        <button class="btn btn-quiet btn-sm" data-action="credit-page" data-value="account/credits">Credit Management · ${credits().toLocaleString()}</button></div>
      <section class="credit-section" data-credit-sec="flash"><h2>Flash Acceleration Pack</h2><p class="muted small">Accelerated Channel · Priority Generation · Cost-effective Choice</p>
        <div class="grid-4">${flashPacks.map((p, i) => creditCard(p, tab === 'flash' && i === 3)).join('')}</div></section>
      <section class="credit-section" data-credit-sec="general"><h2>General Credit Pack</h2><p class="muted small">Available for all models · Support more creation scenarios · Valid for 2 years</p>
        <div class="grid-4">${generalPacks.map((p, i) => creditCard(p, tab === 'general' && i === 3)).join('')}</div></section>
      <section class="credit-section" data-credit-sec="agnes"><h2>Agnes Model Exclusive Credits</h2><p class="muted small">Exclusive model quota, flexibly selectable by creation scale</p>
        <div class="grid-4">${agnesPacks.map((p, i) => creditCard(p, tab === 'agnes' && i === 2)).join('')}</div></section>
      <div class="notice-bar" style="margin-top:18px">预算原子性：并发用尽预算时只允许一个成功，其余返回余额不足；确认前不创建任务、不扣费。</div>
    </div>`;
  }

  /* ============ Account information（对应 account-account） ============ */
  function renderAccount() {
    return html`<div class="page">${pt(t('Account information'), t('账号资料与登录邮箱'), html`<a class="btn btn-ghost btn-sm" href="#/account/credits">Credits →</a>`)}
      <div class="account-tabs"><a href="#/account">Account</a><a href="#/account/credits">Credits</a><a href="#/account/subscription">Subscription management</a><a href="#/upgrade">Upgrade plan</a><a href="#/watermark">AI-Generated Watermark</a><a href="#/settings">Settings</a></div>
      <div class="card card-pad" style="max-width:640px"><div class="list">
        <div class="list-item"><div class="grow"><div class="t">Account</div><div class="d">maker@manju.studio</div></div>${badge('已认证', 'success')}</div>
        <div class="list-item"><div class="grow"><div class="t">E-mail</div><div class="d">maker@manju.studio</div></div><button class="btn btn-ghost btn-sm" data-action="toast" data-value="邮箱修改入口（mock）">修改</button></div>
        <div class="list-item"><div class="grow"><div class="t">工作区</div><div class="d">漫剧工坊 · 4 位成员</div></div><a class="btn btn-quiet btn-sm" href="#/team">管理</a></div>
        <div class="list-item"><div class="grow"><div class="t">Delete Account</div><div class="d">删除后项目、资产与成片母版不可恢复</div></div><button class="btn btn-danger btn-sm" data-action="toast" data-value="删除账号属高风险操作，mock 环境已禁用">Delete</button></div>
      </div></div></div>`;
  }

  /* ============ Credit Management（对应 account-credits） ============ */
  function renderAccountCredits() {
    const rows = [
      ['Short Drama Video Generation', 'Agnes Flash Boost Pack', '-8', '2026/12/24 21:13'],
      ['Daily free Flash video seconds', 'Agnes Flash Boost Pack', '+12', '2026/12/24 11:13'],
      ['Credits Expire', 'Agnes Flash Boost Pack', '-12', '2026/12/22 19:24'],
      ['图片生成 · Seedance 2.5', 'General Credit Pack', '-16', '2026/12/24 20:12'],
      ['成片导出 · 720×1280', 'General Credit Pack', '-40', '2026/12/24 19:03'],
      ['First-Time Free Bonus', 'Agnes Flash Boost Pack', '+30', '2026/12/20 09:00'],
    ];
    return html`<div class="page">${pt(t('Credit Management'), t('积分余额、来源与消耗明细'), html`<a class="btn btn-primary btn-sm" href="#/credits">Purchase Credits</a>`)}
      <div class="account-tabs"><a href="#/account">Account</a><a href="#/account/credits" class="active">Credits</a><a href="#/account/subscription">Subscription management</a><a href="#/upgrade">Upgrade plan</a><a href="#/watermark">AI-Generated Watermark</a><a href="#/settings">Settings</a></div>
      <div class="balance-strip"><div><span class="small muted">General Credits</span><b class="num">${credits().toLocaleString()}</b></div><div><span class="small muted">Agnes Model Credits</span><b class="num">320</b></div><div><span class="small muted">Flash Acceleration</span><b class="num">600 s</b></div></div>
      <h3 style="font-size:15px;margin:22px 0 10px">积分流水</h3>
      <div class="list">${rows.map(([title, pack, delta, time]) => html`<div class="list-item"><div class="grow"><div class="t">${esc(title)}</div><div class="d">${esc(pack)} · ${time}</div></div>
        <b class="num" style="color:${delta.startsWith('+') ? 'var(--success)' : 'var(--text-primary)'}">${delta}</b></div>`).join('')}</div></div>`;
  }

  /* ============ Subscription management（对应 account-subscription） ============ */
  function renderAccountSubscription() {
    const tab = S().subTab || 'plan';
    return html`<div class="page">${pt(t('Subscription management'), t('订阅计划管理与购买记录'), html`<a class="btn btn-primary btn-sm" href="#/upgrade">Go subscribe</a>`)}
      <div class="account-tabs"><a href="#/account">Account</a><a href="#/account/credits">Credits</a><a href="#/account/subscription" class="active">Subscription management</a><a href="#/upgrade">Upgrade plan</a><a href="#/watermark">AI-Generated Watermark</a><a href="#/settings">Settings</a></div>
      <div class="tabs-bar"><div class="seg">${[['plan', 'Subscription plan management'], ['records', 'Purchase records']].map(([k, label]) => `<button class="seg-item${tab === k ? ' data-active' : ''}" data-action="sub-tab" data-value="${k}">${label}</button>`).join('')}</div></div>
      ${tab === 'plan' ? html`<div class="card card-pad" style="max-width:640px"><h3 style="font-size:15px">My membership</h3><p class="muted small" style="margin:8px 0 16px">You have not activated any membership plan</p>
        <div class="empty-state"><p>尚未开通会员</p><a class="btn btn-primary btn-sm" href="#/upgrade">Go subscribe</a></div></div>`
        : html`<div class="list">${[['Credit Store · Carefree Work', '¥ 135', '2026/12/20 10:02', '已完成'], ['Credit Store · Daily Creation', '¥ 50', '2026/12/14 18:31', '已完成']].map(([t, p, d, st]) => html`<div class="list-item"><div class="grow"><div class="t">${t}</div><div class="d">${d}</div></div><b class="num">${p}</b>${badge(st, 'success')}</div>`).join('')}</div>`}</div>`;
  }

  /* ============ AI-Generated Watermark ============ */
  function renderWatermark() {
    return html`<div class="page">${pt(t('AI-Generated Watermark'), t('导出与投稿时的 AI 生成内容标识设置'))}
      <div class="account-tabs"><a href="#/account">Account</a><a href="#/account/credits">Credits</a><a href="#/account/subscription">Subscription management</a><a href="#/upgrade">Upgrade plan</a><a href="#/watermark" class="active">AI-Generated Watermark</a><a href="#/settings">Settings</a></div>
      <div class="card card-pad" style="max-width:640px"><div class="list">
        <div class="list-item"><div class="grow"><div class="t">成片输出水印</div><div class="d">开启后所有导出母版右下角附加「AI Generated」标识</div></div><button class="btn btn-ghost btn-sm" data-action="watermark-toggle" data-value="export">${S().watermarkExport === false ? '已关闭' : '已开启'}</button></div>
        <div class="list-item"><div class="grow"><div class="t">社区投稿标识</div><div class="d">发布至 Pavo.Show 时自动标注 AI 生成</div></div>${badge('强制开启', 'accent')}</div>
        <div class="list-item"><div class="grow"><div class="t">商用无水印权益</div><div class="d">升级 STANDARD 及以上套餐可关闭成片水印</div></div><a class="btn btn-quiet btn-sm" href="#/upgrade">查看套餐</a></div>
      </div></div></div>`;
  }

  export const PAGES_ACCOUNT = {
    renderUpgrade, renderCreditStore, renderAccount, renderAccountCredits,
    renderAccountSubscription, renderWatermark,
  };
