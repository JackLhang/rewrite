// Seetong 去广告 v4 | 2026-12-10
// 日志关键字：[Seetong-Clean] v4 —— 在 Loon 日志里看到它，说明跑的是这一版
// 目标：
//   1) 设备预览页「首月仅需0.99元」 ← va_service?type=tencent_cloud_storage 的 remindText/remind/redirectUrl
//   2) 设备预览页「AI服务 智能识别/总结/搜索」 ← device/list 的 supportCsAi=1（本次抓包仅「院内」为 1）
//      同时清理 va_service 的 aiSummary
//   3) 我的页横幅、AI保安、优惠券、增值服务条幅、浮窗、开屏、设备页云存周卡（沿用 v3）
function seetongClean() {
    var body = $response && $response.body;
    if (!body) {
        $done({});
        return;
    }

    var rawUrl = String(($request && $request.url) || '').split('?')[0];

    var arg = ($argument && typeof $argument === 'object') ? $argument : {};
    function on(key, def) {
        var v = arg[key];
        if (v === undefined || v === null) return def;
        if (typeof v === 'boolean') return v;
        return /^(true|1|on|yes)$/i.test(String(v).trim());
    }

    var removeBanner = on('removeBanner', true);
    var removeAiService = on('removeAiService', true);
    var removeCoupon = on('removeCoupon', true);
    var removeOtherAds = on('removeOtherAds', true);
    var removeDeviceListAd = on('removeDeviceListAd', true);
    var removeCloudPromo = on('removeCloudPromo', true);
    var removeAiCard = on('removeAiCard', true);
    var hideCloudCard = on('hideCloudCard', false);

    var json = null;
    try {
        json = JSON.parse(body);
    } catch (e) {
        $done({});
        return;
    }
    if (!json || typeof json !== 'object') {
        $done({});
        return;
    }

    // ---------- A. 我的页模块表 ----------
    if (/\/seetong-client\/personal\/center\/module\/info$/.test(rawUrl)) {
        if (!Array.isArray(json.data)) {
            $done({});
            return;
        }

        var changed = false;

        if (removeBanner) {
            var beforeModules = json.data.length;
            json.data = json.data.filter(function (mod) {
                var code = String((mod && mod.moduleCode) || '').toLowerCase();
                return !(code === 'advertspace' || (mod && mod.moduleType === 'advertspace'));
            });
            if (json.data.length !== beforeModules) changed = true;
        }

        var dropItems = [];
        if (removeAiService) dropItems.push('ai_service');
        if (removeCoupon) dropItems.push('coupon');

        if (dropItems.length > 0) {
            var emptied = [];
            json.data.forEach(function (mod) {
                if (!mod || !Array.isArray(mod.items)) return;
                var beforeItems = mod.items.length;
                mod.items = mod.items.filter(function (item) {
                    var code = String((item && item.itemCode) || '').toLowerCase();
                    return dropItems.indexOf(code) === -1;
                });
                if (mod.items.length !== beforeItems) changed = true;
                if (beforeItems > 0 && mod.items.length === 0 &&
                    String((mod && mod.moduleCode) || '').toLowerCase() === 'va_service') {
                    emptied.push(mod);
                }
            });
            if (emptied.length > 0) {
                json.data = json.data.filter(function (mod) {
                    return emptied.indexOf(mod) === -1;
                });
                changed = true;
            }
        }

        console.log('[Seetong-Clean] v4 module/info changed=' + changed);
        $done(changed ? { body: JSON.stringify(json) } : {});
        return;
    }

    // ---------- B. 设备列表：关掉 AI 服务标记（决定预览页 AI服务 卡片） ----------
    if (/\/seetong-member-device\/device\/list$/.test(rawUrl)) {
        if (!removeAiCard) {
            $done({});
            return;
        }
        var records = json.data && json.data.records;
        if (!Array.isArray(records)) {
            $done({});
            return;
        }

        var aiTouched = 0;
        records.forEach(function (rec) {
            if (!rec) return;
            if (rec.supportCsAi) { rec.supportCsAi = 0; aiTouched++; }
            // 部分版本用字符串或数组标记 AI 增值服务
            if (typeof rec.vaServices === 'string' && rec.vaServices.indexOf('2') !== -1 && rec.supportCsAi === 0) {
                // 保留其它增值服务标记，仅去掉 AI 项的 2
                var parts = rec.vaServices.split(',').filter(function (s) { return s.trim() !== '2' && s.trim() !== ''; });
                rec.vaServices = parts.join(',');
            }
        });

        console.log('[Seetong-Clean] v4 device/list aiFlagsCleared=' + aiTouched);
        $done(aiTouched > 0 ? { body: JSON.stringify(json) } : {});
        return;
    }

    // ---------- C. 云存服务状态：0.99 文案 + AI 摘要 ----------
    if (/\/seetong-mall\/device\/va_service$/.test(rawUrl)) {
        var isCloud = /type=tencent_cloud_storage/.test(String(($request && $request.url) || ''));

        if (isCloud && hideCloudCard) {
            json.data = null;
            console.log('[Seetong-Clean] v4 cloud card hidden (data=null)');
            $done({ body: JSON.stringify(json) });
            return;
        }

        var va = json.data && json.data.vaService;
        if (!va || typeof va !== 'object') {
            $done({});
            return;
        }

        var touched = false;
        if (removeCloudPromo) {
            if (va.remind !== 0) { va.remind = 0; touched = true; }
            if (va.remindText) { va.remindText = ''; touched = true; }
            if (va.redirectUrl) { va.redirectUrl = ''; touched = true; }
        }
        if (removeAiCard && va.aiSummary) { va.aiSummary = 0; touched = true; }

        console.log('[Seetong-Clean] v4 va_service touched=' + touched + ' cloud=' + isCloud);
        $done(touched ? { body: JSON.stringify(json) } : {});
        return;
    }

    // ---------- D. 广告位接口 ----------
    var isAdSpace =
        /\/seetong-sms\/advert-space\//.test(rawUrl) ||
        /\/seetong-sms\/(floating|screen|device-list)-advert-space$/.test(rawUrl);

    if (isAdSpace) {
        var enable;
        if (/advert-space\/seetong_app_user_center$/.test(rawUrl)) {
            enable = removeBanner;
        } else if (/advert-space\/list\/seetong_app_va_service$/.test(rawUrl)) {
            enable = removeOtherAds;
        } else if (/device-list-advert-space$/.test(rawUrl)) {
            enable = removeDeviceListAd;
        } else {
            enable = removeOtherAds;
        }

        if (!enable || !('data' in json)) {
            $done({});
            return;
        }

        json.data = Array.isArray(json.data) ? [] : null;
        console.log('[Seetong-Clean] v4 adspace cleared ' + rawUrl);
        $done({ body: JSON.stringify(json) });
        return;
    }

    $done({});
}

try {
    seetongClean();
} catch (err) {
    console.log('[Seetong-Clean] v4 error: ' + err);
    $done({});
}
