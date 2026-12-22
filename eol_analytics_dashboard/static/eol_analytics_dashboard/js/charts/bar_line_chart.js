/*
 * bar_line_chart.js
 *
 * Reusable bar + line chart with two y axes by week (D3 v7), used by "Participación semanal":
 *   - bars (left axis):  median weekly dedication, in hours
 *   - line (right axis): percentage of participation, fixed scale 0-100%
 * It only draws. It does not fetch data or manage loading states.
 * It is independent of the box plot and of the line chart: it has its own data parser.
 *
 * Input data (as the API sends it):
 *   { "unit": "hours",
 *     "weeks": [ { "week_start_date": "03-08-2026", "week_number": 1,
 *                  "chart_data": [ { "percentage": 74, "median": 470 } ] }, ... ] }
 *   (chart_data may also be a single object instead of a list)
 *
 * Public API (window.EOLBarLineChart):
 *   parseWeeks(data)  -> items [{ label, order, median, percentage }] sorted by week number.
 *                        Returns [] when there are no weeks.
 *   render(d3, container, items, options)
 *     options.plotHeight   height of the plot area in px, without margins (default 220)
 *     options.minStep      minimum px per week; the chart scrolls horizontally when needed (default 48)
 *     options.barLabel     left axis title (translated), e.g. gettext('Horas de dedicación semanal [mediana]')
 *     options.lineLabel    right axis title (translated), e.g. gettext('Porcentaje de participación semanal')
 *     options.valueFormat  function(hours) -> text for the tooltip (default: one decimal + " h")
 *     options.hoursAxis    left axis in hours: pass EOLDashboard.hoursAxis (function(maxHours) -> { max, ticks }).
 *                          The ticks go at round times and are labelled with options.valueFormat
 *     options.tooltip      optional { show(event, html), move(event), hide() }
 *     options.barLegend    legend text of the bars (default: gettext('Mediana de dedicación semanal'))
 *     options.lineLegend   legend text of the line (default: gettext('Porcentaje de participación semanal'))
 *     options.curve        D3 curve factory for the line (default d3.curveMonotoneX)
 *     options.ariaLabel    accessible description
 *     options.colors       partial override: bar, line, grid, axis. Any CSS color, variables included.
 *   defaultColors          the default colors; change them to restyle every chart at once
 *
 * i18n: user-facing texts go through gettext(); the msgid is in Spanish.
 */
(function (root) {
    'use strict';

    var TOOLTIP_ID = 'eol-bar-line-chart-tooltip';

    var defaultColors = {
        bar: 'var(--tu-blue, #087db2)',      // median dedication: bars
        line: 'var(--tu-pink, #e377a8)',     // participation: line and dots
        grid: '#eef2f5',
        axis: '#666666'                      // axis titles
    };

    var DEFAULTS = {
        plotHeight: 220,
        minStep: 48,
        barLabel: '',
        lineLabel: '',
        valueFormat: null,
        hoursAxis: null,
        tooltip: null,
        ariaLabel: null,
        barLegend: null,
        lineLegend: null,
        curve: null,
        colors: {}
    };

    /* ---------- data ---------- */

    function parseWeeks(data) {
        var weeks = data && Array.isArray(data.weeks) ? data.weeks : [];
        return weeks.map(function (week, index) {
            var stats = Array.isArray(week.chart_data) ? week.chart_data[0] : week.chart_data;
            stats = stats || {};
            var order = Number(week.week_number);
            return {
                label: week.week_start_date,
                order: isFinite(order) ? order : index,
                median: Number(stats.median),
                percentage: Number(stats.percentage)
            };
        }).sort(function (a, b) { return a.order - b.order; });
    }

    /* ---------- helpers ---------- */

    function gettext(msgid) {
        return typeof root.gettext === 'function' ? root.gettext(msgid) : msgid;
    }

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
        var formatHours = options.valueFormat || function (value) { return d3.format(',.1f')(value) + ' h'; };
        var tooltip = options.tooltip || createTooltip();

        container.innerHTML = '';

        var parentWidth = (container.parentElement && container.parentElement.clientWidth) ||
            container.clientWidth || 800;
        var margin = { top: 20, right: 70, bottom: 40, left: 70 };

        // Left axis in hours: round-time ticks. Its labels ("00:30", "1000:00") are wider than numbers,
        // so the left margin grows with the longest one.
        var maxHours = d3.max(items, function (item) { return item.median; });
        var hoursScale = typeof options.hoursAxis === 'function' && typeof options.valueFormat === 'function'
            ? options.hoursAxis(maxHours > 0 ? maxHours : 0) : null;
        var titleOffset = null;   // distance from the axis to the baseline of the left axis title
        if (hoursScale) {
            var tickWidth = widestTickLabel(d3, container, hoursScale.ticks, options.valueFormat);
            titleOffset = tickWidth + 9 + 8;   // labels + tick and padding + gap
            margin.left = Math.max(margin.left, titleOffset + (options.barLabel ? 15 : -4));
        }
        var containerWidth = Math.max(parentWidth, items.length * options.minStep + margin.left + margin.right);
        var width = containerWidth - margin.left - margin.right;

        var x = d3.scaleBand()
            .domain(items.map(function (item) { return String(item.label); }))
            .range([0, width])
            .padding(0.25);

        // Slanted labels when the bands are too narrow to hold the dates horizontally.
        var rotateLabels = x.step() < 76;
        margin.bottom = rotateLabels ? 72 : 40;
        var height = options.plotHeight;

        var yBars = d3.scaleLinear().domain([0, hoursScale ? hoursScale.max : (maxHours > 0 ? maxHours : 1)]).range([height, 0]);
        if (!hoursScale) { yBars.nice(); }

        // Left axis: round times when it is in hours, otherwise about 5 ticks.
        function leftAxis() {
            var axis = d3.axisLeft(yBars);
            return hoursScale ? axis.tickValues(hoursScale.ticks) : axis.ticks(5);
        }
        var yLine = d3.scaleLinear().domain([0, 100]).range([height, 0]);

        var svg = d3.select(container).append('svg')
            .attr('width', containerWidth)
            .attr('height', height + margin.top + margin.bottom)
            .attr('role', 'img')
            .attr('aria-label', options.ariaLabel || gettext('Gráfico de barras y líneas por semana'));

        var chart = svg.append('g')
            .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

        // Grid lines (from the bars axis)
        chart.append('g').attr('class', 'grid')
            .call(leftAxis().tickSize(-width).tickFormat(''))
            .selectAll('line').style('stroke', colors.grid).style('stroke-opacity', '0.7');
        chart.selectAll('.grid path').style('stroke-width', '0');

        // Left axis (bars)
        chart.append('g').attr('class', 'chart-axis')
            .call(leftAxis().tickFormat(hoursScale ? options.valueFormat : d3.format(',~g')));

        // Right axis (line, percentage)
        chart.append('g').attr('class', 'chart-axis')
            .attr('transform', 'translate(' + width + ',0)')
            .call(d3.axisRight(yLine).tickValues([0, 20, 40, 60, 80, 100])
                .tickFormat(function (value) { return value + '%'; }));

        // X axis
        var xAxis = chart.append('g').attr('class', 'chart-axis')
            .attr('transform', 'translate(0,' + height + ')')
            .call(d3.axisBottom(x));
        if (rotateLabels) {
            xAxis.selectAll('text')
                .attr('transform', 'rotate(-45)')
                .style('text-anchor', 'end')
                .attr('dx', '-0.5em')
                .attr('dy', '0.2em');
        }

        // Axis titles
        if (options.barLabel) {
            chart.append('text')
                .attr('transform', 'rotate(-90)')
                .attr('y', titleOffset !== null ? -titleOffset : -margin.left + 12)
                .attr('x', -height / 2)
                .attr('dy', titleOffset !== null ? '0' : '1em')
                .style('text-anchor', 'middle')
                .style('font-size', '11px')
                .style('fill', colors.axis)
                .text(options.barLabel);
        }
        if (options.lineLabel) {
            chart.append('text')
                .attr('transform', 'rotate(90)')
                .attr('y', -width - margin.right + 12)
                .attr('x', height / 2)
                .attr('dy', '1em')
                .style('text-anchor', 'middle')
                .style('font-size', '11px')
                .style('fill', colors.axis)
                .text(options.lineLabel);
        }

        function cx(item) { return x(String(item.label)) + x.bandwidth() / 2; }

        // Bars: median dedication
        chart.selectAll('.bar')
            .data(items)
            .enter().append('rect')
            .attr('class', 'bar')
            .attr('x', function (item) { return x(String(item.label)); })
            .attr('y', function (item) { return yBars(item.median); })
            .attr('width', x.bandwidth())
            .attr('height', function (item) { return height - yBars(item.median); })
            .style('fill', colors.bar);

        // Line: participation percentage (drawn over the bars)
        chart.append('path').datum(items)
            .attr('d', d3.line()
                .x(cx)
                .y(function (item) { return yLine(item.percentage); })
                // Smoothed line. curveMonotoneX never overshoots between points, so the line
                // does not go below 0% or above 100% (d3.curveBasis / curveCardinal could).
                .curve(options.curve || d3.curveMonotoneX))
            .style('fill', 'none').style('stroke', colors.line).style('stroke-width', 2.5);

        chart.selectAll('.pct-dot')
            .data(items)
            .enter().append('circle')
            .attr('class', 'pct-dot')
            .attr('cx', cx)
            .attr('cy', function (item) { return yLine(item.percentage); })
            .attr('r', 4)
            .style('fill', colors.line);

        // Invisible column per week, on top, so hovering anywhere in it shows both values.
        function tooltipHtml(item) {
            return '<strong>' + escapeHtml(item.label) + '</strong><br>' +
                interpolate(gettext('Participación: %(value)s'), { value: item.percentage + '%' }) + '<br>' +
                interpolate(gettext('Mediana de dedicación: %(value)s'), { value: formatHours(item.median) });
        }

        chart.selectAll('.hover-column')
            .data(items)
            .enter().append('rect')
            .attr('class', 'hover-column')
            .attr('x', function (item) { return x(String(item.label)) - (x.step() - x.bandwidth()) / 2; })
            .attr('y', 0)
            .attr('width', x.step())
            .attr('height', height)
            .style('fill', 'transparent')
            .style('cursor', 'pointer')
            .on('mouseover touchstart', function (event, item) { tooltip.show(event, tooltipHtml(item)); })
            .on('mousemove touchmove', function (event) { tooltip.move(event); })
            .on('mouseout touchend', function () { tooltip.hide(); });

        /*
         * Legend. Each series has its own SHAPE besides its color, so it can be told apart without
         * seeing colors (color blindness): bars = square, line = line with a dot.
         * It goes below the chart, centered in the visible width (it stays put when the chart
         * scrolls horizontally).
         */
        var legend = d3.select(container).append('div')
            .attr('class', 'chart-legend')
            .style('position', 'sticky')
            .style('left', '0')
            .style('box-sizing', 'border-box')
            .style('width', parentWidth + 'px')
            .style('display', 'flex')
            .style('justify-content', 'center')
            .style('flex-wrap', 'wrap')
            .style('gap', '8px 24px')
            .style('align-items', 'center')
            .style('padding', '4px 0 0')
            .style('font-size', '12px')
            .style('color', '#333');

        var barItem = legend.append('span').style('display', 'inline-flex').style('align-items', 'center').style('gap', '6px');
        barItem.append('svg').attr('width', 14).attr('height', 14).attr('aria-hidden', 'true')
            .append('rect').attr('width', 14).attr('height', 14).style('fill', colors.bar);
        barItem.append('span').text(options.barLegend || gettext('Mediana de dedicación semanal'));

        var lineItem = legend.append('span').style('display', 'inline-flex').style('align-items', 'center').style('gap', '6px');
        var lineIcon = lineItem.append('svg').attr('width', 28).attr('height', 14).attr('aria-hidden', 'true');
        lineIcon.append('line').attr('x1', 0).attr('x2', 28).attr('y1', 7).attr('y2', 7)
            .style('stroke', colors.line).style('stroke-width', 2.5);
        lineIcon.append('circle').attr('cx', 14).attr('cy', 7).attr('r', 4).style('fill', colors.line);
        lineItem.append('span').text(options.lineLegend || gettext('Porcentaje de participación semanal'));
    }

    function bindResize(container, redraw) {
        if (container.__eolBarLineChartResize) {
            root.removeEventListener('resize', container.__eolBarLineChartResize);
        }
        var timer = null;
        container.__eolBarLineChartResize = function () {
            clearTimeout(timer);
            timer = setTimeout(redraw, 150);
        };
        root.addEventListener('resize', container.__eolBarLineChartResize);
    }

    /* ---------- entry point ---------- */

    function render(d3, container, items, userOptions) {
        if (!container) { return; }

        var options = Object.assign({}, DEFAULTS, userOptions);
        options.colors = Object.assign({}, defaultColors, options.colors);

        draw(d3, container, items, options);
        bindResize(container, function () { draw(d3, container, items, options); });
    }

    root.EOLBarLineChart = {
        parseWeeks: parseWeeks,
        render: render,
        defaultColors: defaultColors
    };
})(typeof window !== 'undefined' ? window : globalThis);
