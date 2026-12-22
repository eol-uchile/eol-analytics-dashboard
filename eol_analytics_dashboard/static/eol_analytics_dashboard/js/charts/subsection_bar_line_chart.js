/*
 * subsection_bar_line_chart.js
 *
 * Reusable bar + line chart with two y axes by subsection (D3 v7), used by "Calificaciones por
 * subsección". One bar per subsection (sequential); the subsection names go below the bars (vertical,
 * cut with "..." when they are longer than 20 characters). The chapters (módulos) are not named in the
 * chart: only a faint dashed line separates them, and the tooltip shows the module of each bar.
 *   - bars (left axis):  average grade, percentage 0-100%
 *   - line (right axis): response rate, percentage 0-100%
 * It only draws. It does not fetch data or manage loading states.
 * It is independent of the other charts.
 *
 * Input data (as the API sends it; the keys of every level are the position numbers of the course):
 *   { "chapters": { "1": { "chapter_id", "chapter_name",
 *       "sequentials": { "1.1": { "sequential_id", "sequential_name",
 *         "chart_data": { "grade_average": 67, "response_rate": 73 } } } } } }
 *   (chart_data may also be a list with one object)
 *
 * Public API (window.EOLSubsectionBarLine):
 *   parseChapters(data) -> items [{ chapterId, chapter, sequentialId, sequential, gradeAverage,
 *                          responseRate }], one per subsection, in course order (sorted by the
 *                          sequential keys, compared as numbers). Returns [] when there are no subsections.
 *   render(d3, container, items, options)
 *     options.plotHeight   height of the plot area in px (default 220)
 *     options.minStep      minimum px per bar; the chart scrolls horizontally when needed (default 16)
 *     options.barLabel     left axis title (translated)
 *     options.lineLabel    right axis title (translated)
 *     options.barLegend    legend text of the bars (default: gettext('Promedio de calificación'))
 *     options.lineLegend   legend text of the line (default: gettext('Tasa de respuesta'))
 *     options.labelLength  max characters of a subsection name before the "..." (default 20)
 *     options.curve        D3 curve factory for the line (default d3.curveMonotoneX)
 *     options.tooltip      optional { show(event, html), move(event), hide() }
 *     options.ariaLabel    accessible description
 *     options.lmsBase / options.courseId  when both are set, each subsection name becomes a link to
 *                          <lmsBase>/courses/<courseId>/jump_to/<sequential_id>
 *     options.colors       partial override: bar, line, grid, axis, border, link. Any CSS color.
 *   defaultColors          the default colors; change them to restyle every chart at once
 *
 * i18n: user-facing texts go through gettext(); the msgid is in Spanish.
 */
(function (root) {
    'use strict';

    var TOOLTIP_ID = 'eol-subsection-bar-line-tooltip';

    var defaultColors = {
        bar: 'var(--tu-blue, #087db2)',      // average grade: bars
        line: 'var(--tu-pink, #e377a8)',     // response rate: line and dots
        grid: '#e6e6e6',
        axis: '#555555',
        border: '#c8c8c8',                   // separators between chapters
        link: 'var(--primary-color, #0075b4)'   // subsection names that are links
    };

    var DEFAULTS = {
        plotHeight: 220,
        lmsBase: '',
        courseId: '',
        minStep: 16,
        barLabel: '',
        lineLabel: '',
        barLegend: null,
        lineLegend: null,
        labelLength: 20,
        curve: null,
        tooltip: null,
        ariaLabel: null,
        colors: {}
    };

    var SEQUENTIAL_GAP = 4;    // px between subsections
    var CHAPTER_GAP = 10;      // px between chapters
    var CHAR_WIDTH = 5.6;      // px per character at 11px, to reserve room for the vertical names

    /* ---------- data ---------- */

    function keyPath(key) {
        return String(key).split('.').map(Number);
    }

    function comparePaths(a, b) {
        for (var i = 0; i < Math.max(a.length, b.length); i += 1) {
            var diff = (a[i] === undefined ? -1 : a[i]) - (b[i] === undefined ? -1 : b[i]);
            if (diff) { return diff; }
        }
        return 0;
    }

    function parseChapters(data) {
        var items = [];

        // The view may send the data already serialized (a JSON string).
        if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (error) { return []; }
        }
        var chapters = data && data.chapters;

        Object.keys(chapters || {}).forEach(function (chapterKey) {
            var chapter = chapters[chapterKey];
            var sequentials = chapter.sequentials || {};
            Object.keys(sequentials).forEach(function (sequentialKey) {
                var sequential = sequentials[sequentialKey];
                var stats = Array.isArray(sequential.chart_data) ? sequential.chart_data[0] : sequential.chart_data;
                stats = stats || {};
                items.push({
                    path: keyPath(sequentialKey),
                    chapterId: chapter.chapter_id || chapterKey,
                    chapter: chapter.chapter_name,
                    sequentialId: sequential.sequential_id,
                    sequential: sequential.sequential_name,
                    gradeAverage: Number(stats.grade_average),
                    responseRate: Number(stats.response_rate)
                });
            });
        });

        items.sort(function (a, b) { return comparePaths(a.path, b.path); });

        return items;
    }

    /* ---------- helpers ---------- */

    // Link to a block in the course: <lmsBase>/courses/<courseId>/jump_to/<block_id>.
    // lmsBase may come with or without https:// (settings.LMS_BASE has no protocol). Null when data is missing.
    function jumpUrl(lmsBase, courseId, blockId) {
        var base = String(lmsBase || '').replace(/\/+$/, '');
        if (!base || !courseId || !blockId) { return null; }
        if (!/^https?:\/\//i.test(base)) { base = 'https://' + base; }
        return base + '/courses/' + encodeURI(courseId) + '/jump_to/' + encodeURI(blockId);
    }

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

    // Groups the (sorted) items and gives every box and group its x position.
    function layout(items, step) {
        var cursor = 0;
        var chapters = [];
        var sequentials = [];
        var chapter = null;
        var sequential = null;

        items.forEach(function (item, index) {
            var newChapter = !chapter || chapter.id !== item.chapterId;
            var newSequential = newChapter || sequential.id !== item.sequentialId;

            if (newSequential && sequential) {
                sequential.end = cursor;
                cursor += newChapter ? CHAPTER_GAP : SEQUENTIAL_GAP;
            }
            if (newChapter) {
                if (chapter) { chapter.end = sequential.end; }
                chapter = { id: item.chapterId, name: item.chapter, start: cursor, end: cursor };
                chapters.push(chapter);
            }
            if (newSequential) {
                sequential = { id: item.sequentialId, name: item.sequential, chapter: item.chapter,
                    start: cursor, end: cursor };
                sequentials.push(sequential);
            }
            item.x = cursor;
            cursor += step;
            if (index === items.length - 1) {
                sequential.end = cursor;
                chapter.end = cursor;
            }
        });

        return { width: cursor, chapters: chapters, sequentials: sequentials };
    }

    // Subsection name cut with "..." when it is longer than maxLength characters.
    function shortName(name, maxLength) {
        name = String(name || '');
        return name.length > maxLength ? name.substring(0, maxLength).replace(/\s+$/, '') + '...' : name;
    }

    function draw(d3, container, items, options) {
        var colors = options.colors;
        var formatPercent = d3.format('.1~f');
        var tooltip = options.tooltip || createTooltip();

        container.innerHTML = '';

        var parentWidth = (container.parentElement && container.parentElement.clientWidth) ||
            container.clientWidth || 800;
        var margin = { top: 20, right: 70, bottom: 20, left: 70 };
        var innerMin = parentWidth - margin.left - margin.right;

        // Bars get all the width available; they never get narrower than minStep.
        var groups = layout(items, options.minStep);
        var gapsWidth = groups.width - items.length * options.minStep;
        var step = Math.max(options.minStep, (innerMin - gapsWidth) / items.length);
        groups = layout(items, step);

        var width = groups.width;
        var height = options.plotHeight;
        var barWidth = step * 0.7;

        // Room below the plot for the vertical subsection names
        var longest = d3.max(groups.sequentials, function (group) {
            return shortName(group.name, options.labelLength).length;
        }) || 0;
        margin.bottom = Math.ceil(longest * CHAR_WIDTH) + 24;

        var yBars = d3.scaleLinear().domain([0, 100]).range([height, 0]);
        var yLine = d3.scaleLinear().domain([0, 100]).range([height, 0]);
        var ticks = [0, 20, 40, 60, 80, 100];

        var svg = d3.select(container).append('svg')
            .attr('width', width + margin.left + margin.right)
            .attr('height', height + margin.top + margin.bottom)
            .attr('role', 'img')
            .attr('aria-label', options.ariaLabel || gettext('Gráfico de barras y líneas por subsección'));

        var plot = svg.append('g')
            .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

        // Grid lines and left axis (bars, percentage)
        plot.append('g')
            .call(d3.axisLeft(yBars).tickValues(ticks).tickSize(-width).tickFormat(''))
            .call(function (axis) {
                axis.select('.domain').remove();
                axis.selectAll('line').attr('stroke', colors.grid);
            });

        plot.append('g')
            .call(d3.axisLeft(yBars).tickValues(ticks).tickFormat(function (value) { return value + '%'; }))
            .call(function (axis) {
                axis.selectAll('text').attr('fill', colors.axis).style('font-size', '12px');
            });

        // Right axis (line, percentage)
        plot.append('g')
            .attr('transform', 'translate(' + width + ',0)')
            .call(d3.axisRight(yLine).tickValues(ticks).tickFormat(function (value) { return value + '%'; }))
            .call(function (axis) {
                axis.selectAll('text').attr('fill', colors.axis).style('font-size', '12px');
            });

        plot.append('line')
            .attr('x1', 0).attr('x2', width).attr('y1', height).attr('y2', height)
            .attr('stroke', '#000');

        // Axis titles
        if (options.barLabel) {
            svg.append('text')
                .attr('transform', 'rotate(-90)')
                .attr('x', -(margin.top + height / 2))
                .attr('y', 16)
                .attr('text-anchor', 'middle')
                .attr('fill', colors.axis)
                .style('font-size', '12px')
                .text(options.barLabel);
        }
        if (options.lineLabel) {
            svg.append('text')
                .attr('transform', 'rotate(90)')
                .attr('x', margin.top + height / 2)
                .attr('y', -(width + margin.left + margin.right) + 16)
                .attr('text-anchor', 'middle')
                .attr('fill', colors.axis)
                .style('font-size', '12px')
                .text(options.lineLabel);
        }

        // Faint dashed separators between chapters, through the plot (the chapters are not named)
        plot.selectAll('.chapter-separator')
            .data(groups.chapters.slice(1))
            .enter().append('line')
            .attr('class', 'chapter-separator')
            .attr('x1', function (group) { return group.start - CHAPTER_GAP / 2; })
            .attr('x2', function (group) { return group.start - CHAPTER_GAP / 2; })
            .attr('y1', 0).attr('y2', height)
            .attr('stroke', colors.border).attr('stroke-dasharray', '2,3');

        /* --- Subsection names below the plot: vertical, centered under their bars --- */

        function nameTooltip(event, group) {
            tooltip.show(event, '<strong>' + escapeHtml(group.name) + '</strong><br>' + escapeHtml(group.chapter));
        }

        // With lmsBase + courseId each name is a link to its subsection (sequential_id) in the course.
        var nameLayer = plot.append('g').attr('class', 'subsection-names');
        groups.sequentials.forEach(function (group) {
            var url = jumpUrl(options.lmsBase, options.courseId, group.id);
            var parent = nameLayer;
            if (url) {
                parent = nameLayer.append('a')
                    .attr('href', url)
                    .attr('target', '_blank')
                    .attr('rel', 'noopener noreferrer')
                    .attr('aria-label', interpolate(gettext('Abrir la subsección "%(value)s" en una pestaña nueva'),
                        { value: group.name }));
            }
            parent.append('text')
                .attr('class', 'subsection-name')
                .attr('transform', 'translate(' + ((group.start + group.end) / 2) + ',' + (height + 8) + ') rotate(-90)')
                .attr('text-anchor', 'end')
                .attr('dy', '0.35em')
                .attr('fill', url ? colors.link : '#222')
                .style('font-size', '11px')
                .style('text-decoration', url ? 'underline' : 'none')   // not only color: it is a link
                .style('cursor', url ? 'pointer' : 'default')
                .text(shortName(group.name, options.labelLength))
                .on('mouseover touchstart', function (event) { nameTooltip(event, group); })
                .on('mousemove touchmove', function (event) { tooltip.move(event); })
                .on('mouseout touchend', function () { tooltip.hide(); });
        });

        /* --- Series: one bar and one line point per item --- */

        function cx(item) { return item.x + step / 2; }

        // Bars: average grade
        plot.selectAll('.bar')
            .data(items)
            .enter().append('rect')
            .attr('class', 'bar')
            .attr('x', function (item) { return item.x + (step - barWidth) / 2; })
            .attr('y', function (item) { return yBars(item.gradeAverage); })
            .attr('width', barWidth)
            .attr('height', function (item) { return height - yBars(item.gradeAverage); })
            .style('fill', colors.bar);

        // Line: response rate (smooth, drawn over the bars)
        plot.append('path').datum(items)
            .attr('d', d3.line()
                .x(cx)
                .y(function (item) { return yLine(item.responseRate); })
                // curveMonotoneX never overshoots between points, so it stays inside 0-100%
                .curve(options.curve || d3.curveMonotoneX))
            .style('fill', 'none').style('stroke', colors.line).style('stroke-width', 2.5);

        plot.selectAll('.response-dot')
            .data(items)
            .enter().append('circle')
            .attr('class', 'response-dot')
            .attr('cx', cx)
            .attr('cy', function (item) { return yLine(item.responseRate); })
            .attr('r', 3)
            .style('fill', colors.line);

        // Tooltip; an invisible column spans the whole height of each bar slot.
        function tooltipHtml(item) {
            return '<strong>' + escapeHtml(item.sequential) + '</strong><br>' +
                interpolate(gettext('Módulo: %(value)s'), { value: escapeHtml(item.chapter) }) + '<br>' +
                interpolate(gettext('Promedio de calificación: %(value)s'),
                    { value: formatPercent(item.gradeAverage) + '%' }) + '<br>' +
                interpolate(gettext('Tasa de respuesta: %(value)s'),
                    { value: formatPercent(item.responseRate) + '%' });
        }

        plot.selectAll('.hover-column')
            .data(items)
            .enter().append('rect')
            .attr('class', 'hover-column')
            .attr('x', function (item) { return item.x; })
            .attr('y', 0)
            .attr('width', step)
            .attr('height', height)
            .style('fill', 'transparent')
            .style('cursor', 'pointer')
            .on('mouseover touchstart', function (event, item) { tooltip.show(event, tooltipHtml(item)); })
            .on('mousemove touchmove', function (event) { tooltip.move(event); })
            .on('mouseout touchend', function () { tooltip.hide(); });

        /*
         * Legend below the chart, centered in the visible width. Each series has its own SHAPE besides
         * its color, so it can be told apart without seeing colors (color blindness):
         * bars = square, line = line with a dot.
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
        barItem.append('span').text(options.barLegend || gettext('Promedio de calificación'));

        var lineItem = legend.append('span').style('display', 'inline-flex').style('align-items', 'center').style('gap', '6px');
        var lineIcon = lineItem.append('svg').attr('width', 28).attr('height', 14).attr('aria-hidden', 'true');
        lineIcon.append('line').attr('x1', 0).attr('x2', 28).attr('y1', 7).attr('y2', 7)
            .style('stroke', colors.line).style('stroke-width', 2.5);
        lineIcon.append('circle').attr('cx', 14).attr('cy', 7).attr('r', 4).style('fill', colors.line);
        lineItem.append('span').text(options.lineLegend || gettext('Tasa de respuesta'));
    }

    function bindResize(container, redraw) {
        if (container.__eolSubsectionBarLineResize) {
            root.removeEventListener('resize', container.__eolSubsectionBarLineResize);
        }
        var timer = null;
        container.__eolSubsectionBarLineResize = function () {
            clearTimeout(timer);
            timer = setTimeout(redraw, 150);
        };
        root.addEventListener('resize', container.__eolSubsectionBarLineResize);
    }

    function render(d3, container, items, userOptions) {
        if (!container) { return; }

        var options = Object.assign({}, DEFAULTS, userOptions);
        options.colors = Object.assign({}, defaultColors, options.colors);

        draw(d3, container, items, options);
        bindResize(container, function () { draw(d3, container, items, options); });
    }

    root.EOLSubsectionBarLine = {
        parseChapters: parseChapters,
        render: render,
        defaultColors: defaultColors
    };
})(typeof window !== 'undefined' ? window : globalThis);
