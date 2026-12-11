// Seetong 去广告 v5 | 2026-12-10
// 日志关键字：[Seetong-Clean] v5 —— Loon 日志出现它说明脚本已下载并执行
// 处理：
//   1) 预览页「首月仅需0.99元」← va_service?type=tencent_cloud_storage 的 remindText / remind / redirectUrl
//   2) 预览页「AI服务 智能识别/总结/搜索」← device/list 的 supportCsAi（本次抓包仅「院内」为 1）
//   3) 我的页横幅 / AI保安 / 优惠券、增值服务条幅、浮窗、开屏、设备页云存周卡
function seetongClean() {
    var body = $response && $response.body;
    if (!body) {
        $done({});
        return;
    }

    var fullUrl = String(($request && $request.url) || '');
    var rawUrl = fullUrl.split('?')[0];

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

    console.log('[Seetong-Clean] v5 hit');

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

        console.log('[Seetong-Clean] v5 module/info changed=' + changed);
        $done(changed ? { body: JSON.stringify(json) } : {});
        return;
    }

    // ---------- B. 设备列表：关掉 AI 服务标记 ----------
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

        var aiCleared = [];
        records.forEach(function (rec) {
            if (!rec) return;
            if (rec.supportCsAi) {
                rec.supportCsAi = 0;
                aiCleared.push(rec.devName || rec.devSn || '?');
            }
        });

        console.log('[Seetong-Clean] v5 device/list aiCleared=' + (aiCleared.join(',') || 'none'));
        $done(aiCleared.length > 0 ? { body: JSON.stringify(json) } : {});
        return;
    }

    // ---------- C. 云存服务状态：0.99 文案 ----------
    if (/\/seetong-mall\/device\/va_service$/.test(rawUrl)) {
        var isCloud = /type=tencent_cloud_storage/.test(fullUrl);

        if (isCloud && hideCloudCard) {
            json.data = null;
            console.log('[Seetong-Clean] v5 cloud card hidden');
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

        console.log('[Seetong-Clean] v5 va_service touched=' + touched + ' cloud=' + isCloud);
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
        console.log('[Seetong-Clean] v5 adspace cleared');
        $done({ body: JSON.stringify(json) });
        return;
    }

    $done({});
}

try {
    seetongClean();
} catch (err) {
    console.log('[Seetong-Clean] v5 error: ' + err);
    $done({});
}
