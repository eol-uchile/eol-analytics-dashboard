/*
 * Tab "Actividad por módulo".
 *
 *  - dedicacion_seccion: box plot, drawn by the shared loader EOLDashboard.loadBoxPlotChart.
 *    Its data comes from the view, through the key "sectionDedicationData" of the JSON block
 *    #activity_per_module_config rendered by activity_per_module.html.
 *  - dedicacion_subseccion: box plot by subsection (the label is the sequential name), same loader.
 *    Key "subsectionDedicationData" of the same block.
 *  - calificaciones_subseccion: no data yet, so it is left in the "empty" state.
 */
(function (window) {
    'use strict';

    var dashboard = window.EOLDashboard;
    if (!dashboard) { return; }

    // Resolved at call time so the translation catalog can be loaded after this file.
    function gettext(msgid) {
        return typeof window.gettext === 'function' ? window.gettext(msgid) : msgid;
    }

    // Leaves a chart in the "empty" state ("Los datos de este gráfico aún no están disponibles.").
    // Replace it with the real loader when the grades data exists.
    function showEmpty(panel, chartId) {
        var wrapper = panel.querySelector('#' + chartId + '-chart-wrapper');
        if (wrapper) {
            wrapper.setAttribute('data-state', 'empty');
            wrapper.setAttribute('aria-busy', 'false');
        }
        return false;
    }

    dashboard.registerTab('activity_per_module', {
        // The retry button of the dashboard calls this function again for the whole tab.
        load: function (panel) {
            return Promise.all([
                dashboard.loadBoxPlotChart(panel, {
                    configId: 'activity_per_module_config',
                    chartId: 'dedicacion-seccion',
                    configKey: 'sectionDedicationData',
                    yLabel: function () { return gettext('Horas de dedicación por sección'); }
                }),
                dashboard.loadBoxPlotChart(panel, {
                    configId: 'activity_per_module_config',
                    chartId: 'dedicacion-subseccion',
                    configKey: 'subsectionDedicationData',
                    yLabel: function () { return gettext('Minutos de dedicación por subsección'); }
                }),
                showEmpty(panel, 'calificaciones-subseccion')
            ]).then(function (results) {
                return results.some(Boolean);
            });
        }
    });
})(window);
