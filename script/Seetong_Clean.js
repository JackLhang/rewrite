( => {
 const body = $response?.body;
 if (!body) return $done({});

 const rawUrl = ($request?.url || '').split('?')[0];

 const arg = ($argument && typeof $argument === 'object')? $argument: {};
 const on = (key, def) => {
 const v = arg[key];
 if (v === undefined || v === null) return def;
 if (typeof v === 'boolean') return v;
 return /^(true|1|on|yes)$/i.test(String(v).trim);
 };

 const removeBanner = on('removeBanner', true); // 个人中心横幅（广告模块 + 横幅接口）
 const removeAiService = on('removeAiService', true); // 增值服务里的 AI保安
 const removeCoupon = on('removeCoupon', true); // 增值服务里的 优惠券
 const removeOtherAds = on('removeOtherAds', true); // 增值服务广告条 / 浮窗 / 开屏

 let json;
 try {
 json = JSON.parse(body);
 } catch (e) {
 return $done({});
 }

 // ---------- 1) 我的页模块列表 ----------
 if (/\/seetong-client\/personal\/center\/module\/info$/.test(rawUrl)) {
 if (!Array.isArray(json?.data)) return $done({});

 let changed = false;

 json.data = json.data.filter(mod => {
 const code = String(mod?.moduleCode || '').toLowerCase;
 if (removeBanner && (code === 'advertspace' || mod?.moduleType === 'advertspace')) {
 changed = true;
 return false;
 }
 return true;
 });

 const dropItems = [];
 if (removeAiService) dropItems.push('ai_service');
 if (removeCoupon) dropItems.push('coupon');

 if (dropItems.length) {
 json.data.forEach(mod => {
 if (!Array.isArray(mod?.items)) return;
 const before = mod.items.length;
 mod.items = mod.items.filter(item =>!dropItems.includes(String(item?.itemCode || '').toLowerCase));
 if (mod.items.length!== before) changed = true;
 if (mod.items.length === 0 && before > 0 && String(mod?.moduleCode || '') === 'va_service') {
 // 增值服务被清空时连带移除模块，避免留一个空卡片
 mod.__empty = true;
 }
 });
 json.data = json.data.filter(mod => {
 if (!mod.__empty) return true;
 changed = true;
 return false;
 });
 }

 return $done(changed? { body: JSON.stringify(json) }: {});
 }

 // ---------- 2) 广告位接口 ----------
 const isAdSpace =
 /\/seetong-sms\/advert-space\//.test(rawUrl) ||
 /\/seetong-sms\/(floating|screen)-advert-space$/.test(rawUrl);

 if (isAdSpace) {
 const isVaServiceAd = /advert-space\/list\/seetong_app_va_service/.test(rawUrl);
 const isBannerAd = /advert-space\/seetong_app_user_center/.test(rawUrl);

 let enable = false;
 if (isBannerAd) enable = removeBanner;
 else if (isVaServiceAd) enable = removeOtherAds;
 else enable = removeOtherAds;

 if (!enable) return $done({});
 if (!json || typeof json!== 'object' ||!('data' in json)) return $done({});

 json.data = Array.isArray(json.data)? []: null;
 return $done({ body: JSON.stringify(json) });
 }

 return $done({});
});
