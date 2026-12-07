/*
 * Tab "Videos".
 *
 *  - visualizacion_videos: box plot grouped by chapter and sequential (one box per video), drawn by
 *    EOLGroupedBoxPlot (js/charts/grouped_box_plot_chart.js) with the loader of this file.
 *    Its data comes from the view, through the key "videoViewsData" of the JSON block
 *    #videos_config rendered by videos.html ({ "chapters": { ... } }).
 *  - interaccion_videos: bars (students who watched) + line (average interactions), same header by
 *    chapter and sequential, drawn by EOLGroupedBarLine (js/charts/grouped_bar_line_chart.js).
 *    Key "videoInteractionData" of the same JSON block.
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

    /**
     * Draws one chart of the tab. Resolves true when it was drawn.
     *   spec: { chartId, configKey, scriptAttr, globalName, draw(chart, items, container) }
     *   scriptAttr: data attribute of the config block with the URL of the chart script
     *   globalName: global object exposed by that script (it must have parseChapters and render)
     */
    function loadChart(panel, spec) {
        var wrapper = panel.querySelector('#' + spec.chartId + '-chart-wrapper');
        var container = panel.querySelector('#' + spec.chartId + '-chart');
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
            ensure(node && node.getAttribute(spec.scriptAttr), function () { return !!window[spec.globalName]; })
        ]).then(function () {
            var chart = window[spec.globalName];
            var items = chart.parseChapters(config[spec.configKey]);
            if (!items.length) {
                setState(wrapper, 'empty');
                return false;
            }
            // Mark it ready before drawing, so the container is visible and has a width.
            setState(wrapper, 'ready');
            spec.draw(chart, items, container);
            return true;
        }).catch(function (error) {
            console.error('[videos] Could not show "' + spec.chartId + '"', error);
            setState(wrapper, 'error');
            return false;
        });
    }

    // Visualización de videos: box plot of the percentage of the video watched.
    function loadVisualizacionVideos(panel) {
        return loadChart(panel, {
            chartId: 'visualizacion-videos',
            configKey: 'videoViewsData',
            scriptAttr: 'data-grouped-box-plot-src',
            globalName: 'EOLGroupedBoxPlot',
            draw: function (chart, items, container) {
                chart.render(window.d3, container, items, {
                    yLabel: gettext('Porcentaje de visualización del video')
                });
            }
        });
    }

    // Interacción con los videos: bars (students who watched) + line (average interactions).
    function loadInteraccionVideos(panel) {
        return loadChart(panel, {
            chartId: 'interaccion-videos',
            configKey: 'videoInteractionData',
            scriptAttr: 'data-grouped-bar-line-chart-src',
            globalName: 'EOLGroupedBarLine',
            draw: function (chart, items, container) {
                chart.render(window.d3, container, items, {
                    barLabel: gettext('Estudiantes que visualizaron el video'),
                    lineLabel: gettext('Promedio de interacciones')
                });
            }
        });
    }

    dashboard.registerTab('videos', {
        // The retry button of the dashboard calls this function again for the whole tab.
        load: function (panel) {
            return Promise.all([
                loadVisualizacionVideos(panel),
                loadInteraccionVideos(panel)
            ]).then(function (results) {
                return results.some(Boolean);
            });
        }
    });
})(window, document);
