/*
 * line_area_chart.js
 *
 * Reusable line chart with an error band by week (D3 v7), styled like the dashboard "Completitud" chart.
 * It takes the box plot items of each week and draws:
 *   - the median as a solid line with a dot per week, and
 *   - a band around it whose width goes from the first quartile to the third quartile.
 * It only draws. It does not fetch data or manage loading states: see chart_data_source.js.
 *
 * Input items (one point per item, in the order given):
 *   { label, firstQuartile, median, thirdQuartile }   (any other field of the item is ignored)
 *
 * Public API (window.EOLLineChart):
 *   render(d3, container, items, options)
 *     options.plotHeight   height of the plot area in px, without margins (default 180)
 *     options.minStep      minimum px per week; the chart scrolls horizontally when needed (default 80)
 *     options.yLabel       y axis title; pass it already translated, e.g. gettext('Completitud acumulada')
 *     options.yMax         fixed top of the y axis (default: highest third quartile + 15%)
 *     options.showBand     draw the first-to-third quartile band (default true)
 *     options.curve        D3 curve factory for the line and the band (default d3.curveLinear),
 *                          e.g. d3.curveMonotoneX for a smooth line
 *     options.valueFormat  function(value) -> text, used in the tooltip (default: one decimal)
 *     options.hoursAxis    y axis in hours: pass EOLDashboard.hoursAxis (function(maxHours) -> { max, ticks }).
 *                          The ticks go at round times and are labelled with options.valueFormat
 *     options.tooltip      optional { show(event, html), move(event), hide() }, e.g. the dashboard
 *                          helpers showTooltip / moveTooltip / hideTooltip. By default a .d3-tooltip
 *                          element is created.
 *     options.ariaLabel    accessible description; defaults to a translated generic text
 *     options.colors       partial override of the colors: line, band, grid, axis.
 *                          Any CSS color works, including variables such as 'var(--tu-green)'.
 *                          "band" defaults to the color of the line.
 *   defaultColors          the default colors; change them to restyle every chart at once
 *
 * i18n: user-facing texts go through gettext(). The msgid is in Spanish; the translation comes
 * from Django's JavaScript catalog (window.gettext). Without the catalog the msgid is shown.
 */
(function (root) {
    'use strict';

    var TOOLTIP_ID = 'eol-line-chart-tooltip';

    var defaultColors = {
        line: 'var(--tu-green, #00a676)',       // median: line and dots
        band: null,                             // quartile band; null = same color as the line
        grid: '#eef2f5',
        axis: '#666666'                         // y axis title
    };

    var DEFAULTS = {
        plotHeight: 180,
        minStep: 80,
        yLabel: '',
        yMax: null,
        showBand: true,
        curve: null,
        valueFormat: null,
        hoursAxis: null,
        tooltip: null,
        ariaLabel: null,
        colors: {}
    };

    /* ---------- helpers ---------- */

    // Resolved at call time so the catalog can be loaded after this file.
    function gettext(msgid) {
        return typeof root.gettext === 'function' ? root.gettext(msgid) : msgid;
    }

    // Replaces %(name)s placeholders, using Django's interpolate when it is available.
    function interpolate(format, values) {
        if (typeof root.interpolate === 'function') {
            return root.interpolate(format, values, true);
        }
        return format.replace(/%\((\w+)\)s/g, function (match, name) {
            return String(values[name]);
        });
    }

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, function (character) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
        });
    }

    // Default tooltip: one shared .d3-tooltip element, positioned next to the pointer.
    function createTooltip() {
        var element = document.getElementById(TOOLTIP_ID);
        if (!element) {
            element = document.createElement('div');
            element.id = TOOLTIP_ID;
            element.className = 'd3-tooltip';
            document.body.appendChild(element);
        }

        function move(event) {
            var point = (event.touches && event.touches[0]) || event;
            element.style.left = (point.pageX + 12) + 'px';
            element.style.top = (point.pageY - 28) + 'px';
        }

        return {
            show: function (event, html) {
                element.innerHTML = html;
                element.style.opacity = '1';
                move(event);
            },
            move: move,
            hide: function () { element.style.opacity = '0'; }
        };
    }

    /* ---------- drawing ---------- */

    // Width in px of the widest tick label, measured with the real font of the page: an invisible copy of the
    // axis is drawn inside the container, so it gets the same styles. The left margin and the axis title
    // are placed from it, because the labels in hours ("1000:00") are wider than numbers.
    function widestTickLabel(d3, container, ticks, format) {
        var probe = d3.select(container).append('svg')
            .style('position', 'absolute').style('visibility', 'hidden');
        var scale = d3.scaleLinear().domain([ticks[0], ticks[ticks.length - 1]]).range([100, 0]);
        probe.append('g').attr('class', 'chart-axis')
            .call(d3.axisLeft(scale).tickValues(ticks).tickFormat(format));
        var widest = 0;
        probe.selectAll('.tick text').each(function () {
            widest = Math.max(widest, this.getBBox().width);
        });
        probe.remove();
        if (widest > 0) { return Math.ceil(widest); }
        // The container is not visible (nothing to measure): estimate from the number of characters.
        return Math.ceil(6.5 * d3.max(ticks, function (value) { return String(format(value)).length; }));
    }

    function draw(d3, container, items, options) {
        var colors = options.colors;
        var formatValue = options.valueFormat || d3.format('.1f');
        var tooltip = options.tooltip || createTooltip();

        container.innerHTML = '';

        var maxValue = options.yMax !== null && options.yMax !== undefined
            ? options.yMax
            : d3.max(items, function (item) { return Math.max(item.thirdQuartile, item.median); }) * 1.15;
        if (!(maxValue > 0)) { maxValue = 1; }

        var margin = { top: 20, right: 20, bottom: 40, left: 60 };

        // Y axis in hours: round-time ticks. Its labels ("00:30", "1000:00") are wider than numbers,
        // so the left margin grows with the longest one.
        var hoursScale = typeof options.hoursAxis === 'function' && typeof options.valueFormat === 'function'
            ? options.hoursAxis(maxValue) : null;
        var titleOffset = null;   // distance from the axis to the baseline of the y axis title
        if (hoursScale) {
            var tickWidth = widestTickLabel(d3, container, hoursScale.ticks, options.valueFormat);
            titleOffset = tickWidth + 9 + 8;   // labels + tick and padding + gap
            margin.left = Math.max(margin.left, titleOffset + (options.yLabel ? 15 : -4));
        }
        var height = options.plotHeight;
        var parentWidth = (container.parentElement && container.parentElement.clientWidth) ||
            container.clientWidth || 800;
        var containerWidth = Math.max(parentWidth, items.length * options.minStep);
        var width = containerWidth - margin.left - margin.right;

        // One point per item, centered in its slot (same positions as a band scale).
        var x = d3.scalePoint()
            .domain(items.map(function (item) { return String(item.label); }))
            .range([0, width])
            .padding(0.5);

        var y = d3.scaleLinear().domain([0, hoursScale ? hoursScale.max : maxValue]).range([height, 0]);
        if (!hoursScale) { y.nice(); }

        // Y axis: round times when it is in hours, otherwise about 5 ticks.
        function leftAxis() {
            var axis = d3.axisLeft(y);
            return hoursScale ? axis.tickValues(hoursScale.ticks) : axis.ticks(5);
        }

        var svg = d3.select(container).append('svg')
            .attr('width', containerWidth)
            .attr('height', height + margin.top + margin.bottom)
            .attr('role', 'img')
            .attr('aria-label', options.ariaLabel || gettext('Gráfico de líneas por semana'));

        var chart = svg.append('g')
            .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

        // Grid lines
        chart.append('g').attr('class', 'grid')
            .call(leftAxis().tickSize(-width).tickFormat(''))
            .selectAll('line').style('stroke', colors.grid).style('stroke-opacity', '0.7');
        chart.selectAll('.grid path').style('stroke-width', '0');

        // Axes
        chart.append('g').attr('class', 'chart-axis')
            .call(leftAxis().tickFormat(hoursScale ? options.valueFormat : function (value) { return Math.round(value * 10) / 10; }));

        chart.append('g').attr('class', 'chart-axis')
            .attr('transform', 'translate(0,' + height + ')')
            .call(d3.axisBottom(x).tickFormat(function (label) {
                return label.length > 11 ? label.substring(0, 9) + '...' : label;
            }));

        if (options.yLabel) {
            chart.append('text')
                .attr('transform', 'rotate(-90)')
                .attr('y', titleOffset !== null ? -titleOffset : -margin.left + 15)
                .attr('x', -height / 2)
                .attr('dy', titleOffset !== null ? '0' : '1em')
                .style('text-anchor', 'middle')
                .style('font-size', '11px')
                .style('fill', colors.axis)
                .text(options.yLabel);
        }

        /* --- Series: the quartile band (behind) and the median line with a dot per week --- */

        var curve = options.curve || d3.curveLinear;
        var bandColor = colors.band || colors.line;

        function px(item) { return x(String(item.label)); }

        // Band: between the first and the third quartile
        if (options.showBand) {
            chart.append('path').datum(items)
                .attr('d', d3.area()
                    .x(px)
                    .y0(function (item) { return y(item.firstQuartile); })
                    .y1(function (item) { return y(item.thirdQuartile); })
                    .curve(curve))
                .style('fill', bandColor).style('fill-opacity', 0.25).style('pointer-events', 'none');
        }

        // Median: solid line with a dot per week
        chart.append('path').datum(items)
            .attr('d', d3.line()
                .x(px)
                .y(function (item) { return y(item.median); })
                .curve(curve))
            .style('fill', 'none').style('stroke', colors.line).style('stroke-width', 3);

        chart.selectAll('.median-dot')
            .data(items)
            .enter().append('circle')
            .attr('class', 'median-dot')
            .attr('cx', px)
            .attr('cy', function (item) { return y(item.median); })
            .attr('r', 6)
            .style('fill', colors.line);

        // Invisible column per week, on top, so hovering anywhere in it shows the values.
        function tooltipHtml(item) {
            return '<strong>' + escapeHtml(item.label) + '</strong><br>' +
                interpolate(gettext('Tercer cuartil: %(value)s'), { value: formatValue(item.thirdQuartile) }) + '<br>' +
                interpolate(gettext('Mediana: %(value)s'), { value: formatValue(item.median) }) + '<br>' +
                interpolate(gettext('Primer cuartil: %(value)s'), { value: formatValue(item.firstQuartile) });
        }

        var columnWidth = Math.max(x.step(), 1);
        chart.selectAll('.hover-column')
            .data(items)
            .enter().append('rect')
            .attr('class', 'hover-column')
            .attr('x', function (item) { return px(item) - columnWidth / 2; })
            .attr('y', 0)
            .attr('width', columnWidth)
            .attr('height', height)
            .style('fill', 'transparent')
            .style('cursor', 'pointer')
            .on('mouseover touchstart', function (event, item) { tooltip.show(event, tooltipHtml(item)); })
            .on('mousemove touchmove', function (event) { tooltip.move(event); })
            .on('mouseout touchend', function () { tooltip.hide(); });
    }

    // Redraws the chart when the window is resized (one listener per container).
    function bindResize(container, redraw) {
        if (container.__eolLineChartResize) {
            root.removeEventListener('resize', container.__eolLineChartResize);
        }
        var timer = null;
        container.__eolLineChartResize = function () {
            clearTimeout(timer);
            timer = setTimeout(redraw, 150);
        };
        root.addEventListener('resize', container.__eolLineChartResize);
    }

    /* ---------- entry point ---------- */

    function render(d3, container, items, userOptions) {
        if (!container) { return; }

        var options = Object.assign({}, DEFAULTS, userOptions);
        options.colors = Object.assign({}, defaultColors, options.colors);

        draw(d3, container, items, options);
        bindResize(container, function () { draw(d3, container, items, options); });
    }

    root.EOLLineChart = {
        render: render,
        defaultColors: defaultColors
    };
})(typeof window !== 'undefined' ? window : globalThis);
