// 2026-12-09
// 原版逻辑保持不动，新增「移除无门槛红包条幅」
// 红包条幅形态（ITHomeClient 9.56 抓包）：feedType=10023、feedContent.templateName="hongbao"，
// data 内含 hongbaoType / hongbaoEventTitle / jdUrlIos / tbUrlIos 等联盟跳转字段

(() => {
    if (!$response?.body) return $done({});

    let modified = false;
    let body;

    try {
        body = JSON.parse($response.body);
    } catch (e) {
        console.log(`JSON解析失败: ${e.message}`);
        return $done({});
    }

    // 获取参数值
    const removeAllBanners = $argument?.removeAllBanners !== undefined ? $argument.removeAllBanners : true;
    const removePinnedArticles = $argument?.removePinnedArticles !== undefined ? $argument.removePinnedArticles : true;
    const removeHongbao = $argument?.removeHongbao !== undefined ? $argument.removeHongbao : true;
    // 以下三个为可选附加项，插件开关默认关闭，不开则完全不影响原有行为
    const removeEventCalendar = $argument?.removeEventCalendar !== undefined ? $argument.removeEventCalendar : false;
    const removeLoginGuide = $argument?.removeLoginGuide !== undefined ? $argument.removeLoginGuide : false;
    const removePromoAll = $argument?.removePromoAll !== undefined ? $argument.removePromoAll : false;

    // 移除全部横幅
    const removeAllBannersFunc = () => {
        if (!removeAllBanners) return;

        if (Array.isArray(body?.data?.list)) {
            const originalLength = body.data.list.length;
            body.data.list = body.data.list.filter(item =>
                item.feedType !== 10002
            );
            modified ||= (originalLength !== body.data.list.length);
        }
    };

    // 移除置顶文章
    const removePinnedArticlesFunc = () => {
        if (!removePinnedArticles) return;

        if (Array.isArray(body?.data?.list)) {
            const originalLength = body.data.list.length;
            body.data.list = body.data.list.filter(item =>
                item.feedType !== 10003
            );
            modified ||= (originalLength !== body.data.list.length);
        }
    };

    // 移除横幅广告
    const removeBannerAdsFunc = () => {
        if (!Array.isArray(body?.data?.list)) return;

        body.data.list.forEach(item => {
            if (item.feedContent?.focusNewsData && Array.isArray(item.feedContent.focusNewsData)) {
                const originalLength = item.feedContent.focusNewsData.length;
                item.feedContent.focusNewsData = item.feedContent.focusNewsData.filter(ad =>
                    !ad.isAd
                );
                modified ||= (originalLength !== item.feedContent.focusNewsData.length);
            }
        });
    };

    // 移除信息流广告（flag===2 或 feedType===10004，或 smallTags 中有 text==="广告"）
    const removeFeedAdsFunc = () => {
        if (!Array.isArray(body?.data?.list)) return;

        const originalLength = body.data.list.length;
        body.data.list = body.data.list.filter(item => {

            if (item.feedContent?.flag === 2 || item.feedType === 10004) {
                return false;
            }

            if (item.feedContent?.smallTags && Array.isArray(item.feedContent.smallTags)) {
                const hasAdTag = item.feedContent.smallTags.some(tag =>
                    typeof tag.text === 'string' && tag.text === '广告'
                );
                if (hasAdTag) {
                    return false;
                }
            }

            return true;
        });

        modified ||= (originalLength !== body.data.list.length);
    };

    // 判断是否「无门槛红包」条幅
    // 1) 主判据：feedType=10023 且 templateName=hongbao
    // 2) 兜底：官方改模板名时，靠 data 里的红包模板字段识别，避免失效
    const HONGBAO_TEMPLATES = ['hongbao', 'hongbaopro', 'redpacket', 'redpack'];
    const isHongbaoBanner = (item) => {
        if (!item || item.feedType !== 10023) return false;

        const content = item.feedContent || {};
        const template = String(content.templateName || '').trim().toLowerCase();
        if (HONGBAO_TEMPLATES.includes(template)) return true;

        let templateData = content.data;
        if (templateData && typeof templateData === 'object') {
            try {
                templateData = JSON.stringify(templateData);
            } catch (e) {
                templateData = '';
            }
        }
        if (typeof templateData !== 'string' || !templateData) return false;

        return /hongbaoEventTitle|hongbaoType|jdUrlIos|jdUrlAndroid|tbUrlIos|tbUrlAndroid/i.test(templateData);
    };

    // 移除无门槛红包条幅
    const removeHongbaoFunc = () => {
        if (!removeHongbao) return;
        if (!Array.isArray(body?.data?.list)) return;

        const originalLength = body.data.list.length;
        body.data.list = body.data.list.filter(item => !isHongbaoBanner(item));
        modified ||= (originalLength !== body.data.list.length);
    };

    // 附加项：事件日历（feedType=10029）
    const removeEventCalendarFunc = () => {
        if (!removeEventCalendar) return;
        if (!Array.isArray(body?.data?.list)) return;

        const originalLength = body.data.list.length;
        body.data.list = body.data.list.filter(item => item.feedType !== 10029);
        modified ||= (originalLength !== body.data.list.length);
    };

    // 附加项：登录引导卡片（feedType=10023，templateName=loginGuidePro）
    const removeLoginGuideFunc = () => {
        if (!removeLoginGuide) return;
        if (!Array.isArray(body?.data?.list)) return;

        const originalLength = body.data.list.length;
        body.data.list = body.data.list.filter(item => {
            const template = String(item?.feedContent?.templateName || '').trim().toLowerCase();
            return !(item.feedType === 10023 && (template === 'loginguidepro' || template === 'loginguide'));
        });
        modified ||= (originalLength !== body.data.list.length);
    };

    // 附加项：其它推广模板卡片（feedType=10023，排除已单列处理的红包/登录引导）
    const removePromoAllFunc = () => {
        if (!removePromoAll) return;
        if (!Array.isArray(body?.data?.list)) return;

        const originalLength = body.data.list.length;
        body.data.list = body.data.list.filter(item => {
            if (item.feedType !== 10023) return true;
            const template = String(item?.feedContent?.templateName || '').trim().toLowerCase();
            if (template === 'loginguidepro' || template === 'loginguide') return true;
            if (isHongbaoBanner(item)) return true; // 红包条幅由 removeHongbao 独立控制
            return false;
        });
        modified ||= (originalLength !== body.data.list.length);
    };

    // 执行所有过滤函数
    removeAllBannersFunc();
    removePinnedArticlesFunc();
    removeBannerAdsFunc();
    removeFeedAdsFunc();
    removeHongbaoFunc();
    removeEventCalendarFunc();
    removeLoginGuideFunc();
    removePromoAllFunc();

    // 仅在修改时重新序列化
    $done(modified ? {
        body: JSON.stringify(body),
    } : {});
})();
