/*
 * Tab "Videos".
 *
 *  - visualizacion_videos: box plot grouped by chapter and sequential (one box per video), drawn by
 *    EOLGroupedBoxPlot (js/charts/grouped_box_plot_chart.js) with the loader of this file.
 *    Its data comes from the view, through the key "videoViewsData" of the JSON block
 *    #videos_config rendered by videos.html ({ "chapters": { ... } }).
 */
(function (window, document) {
    'use strict';

    var dashboard = window.EOLDashboard;
    if (!dashboard) { return; }

    var CONFIG_ID = 'videos_config';

    // Resolved at call time so the translation catalog can be loaded after this file.
    function gettext(msgid) {
        return typeof window.gettext === 'function' ? window.gettext(msgid) : msgid;
    }

    /* ---------- own helpers (independent of the other chart loaders) ---------- */

    var scripts = {};

    function loadScript(src) {
        if (!src) { return Promise.reject(new Error('Missing script URL in #' + CONFIG_ID)); }
        if (!scripts[src]) {
            scripts[src] = new Promise(function (resolve, reject) {
                var el = document.createElement('script');
                el.src = src;
                el.async = true;
                el.onload = resolve;
                el.onerror = function () {
                    delete scripts[src];
                    reject(new Error('Could not load ' + src));
                };
                document.head.appendChild(el);
            });
        }
        return scripts[src];
    }

    function ensure(src, isReady) {
        return isReady() ? Promise.resolve() : loadScript(src);
    }

    function setState(wrapper, state) {
        if (!wrapper) { return; }
        wrapper.setAttribute('data-state', state);
        wrapper.setAttribute('aria-busy', state === 'loading' ? 'true' : 'false');
    }

    // Resolves true when the chart was drawn.
    function loadVisualizacionVideos(panel) {
        var wrapper = panel.querySelector('#visualizacion-videos-chart-wrapper');
        var container = panel.querySelector('#visualizacion-videos-chart');
        var node = document.getElementById(CONFIG_ID);
        var config = {};

        setState(wrapper, 'loading');

        try {
            config = node ? (JSON.parse(node.textContent) || {}) : {};
        } catch (error) {
            console.error('[videos] Invalid config block "' + CONFIG_ID + '"', error);
        }

        return Promise.all([
            ensure(node && node.getAttribute('data-d3-src'), function () { return !!window.d3; }),
            ensure(node && node.getAttribute('data-grouped-box-plot-src'), function () { return !!window.EOLGroupedBoxPlot; })
        ]).then(function () {
            var items = window.EOLGroupedBoxPlot.parseChapters(config.videoViewsData);
            if (!items.length) {
                setState(wrapper, 'empty');
                return false;
            }
            // Mark it ready before drawing, so the container is visible and has a width.
            setState(wrapper, 'ready');
            window.EOLGroupedBoxPlot.render(window.d3, container, items, {
                yLabel: gettext('Porcentaje de visualización del video')
            });
            return true;
        }).catch(function (error) {
            console.error('[videos] Could not show "visualizacion-videos"', error);
            setState(wrapper, 'error');
            return false;
        });
    }

    dashboard.registerTab('videos', {
        // The retry button of the dashboard calls this function again for the whole tab.
        load: function (panel) {
            return loadVisualizacionVideos(panel);
        }
    });
})(window, document);
