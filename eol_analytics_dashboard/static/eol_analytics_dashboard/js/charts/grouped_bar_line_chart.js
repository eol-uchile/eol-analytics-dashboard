/*
 * grouped_bar_line_chart.js
 *
 * Reusable bar + line chart with two y axes, grouped by chapter and sequential (D3 v7), used by the
 * second chart of the Videos tab. Each bar is one block (video) of the course; two header rows above
 * the plot show the chapter and the sequential each video belongs to (same header as
 * grouped_box_plot_chart.js).
 *   - bars (left axis):  percentage of students who watched the video, fixed scale 0-100%
 *   - line (right axis): average number of interactions (play, pause, seek)
 * It only draws. It does not fetch data or manage loading states.
 * It is independent of the other charts.
 *
 * Input data (as the API sends it; the keys of every level are the position numbers of the course):
 *   { "chapters": { "1": { "chapter_id", "chapter_name",
 *       "sequentials": { "1.1": { "sequential_id", "sequential_name",
 *         "verticals": { "1.1.2": { "vertical_id", "vertical_name",
 *           "blocks": { "1.1.2.2": { "block_id", "block_name",
 *              "chart_data": { "view_percentage": 35, "interaction_average": 14.07 } } } } } } } } } }
 *   (chart_data may also be a list with one object)
 *
 * Public API (window.EOLGroupedBarLine):
 *   parseChapters(data) -> items [{ chapterId, chapter, sequentialId, sequential, vertical, block,
 *                          viewPercentage, interactionAverage }], in course order (sorted by the block
 *                          keys, compared as numbers). Returns [] when there are no blocks.
 *   render(d3, container, items, options)
 *     options.plotHeight   height of the plot area in px, without headers (default 220)
 *     options.minStep      minimum px per video; the chart scrolls horizontally when needed (default 16)
 *     options.barLabel     left axis title (translated)
 *     options.lineLabel    right axis title (translated)
 *     options.barLegend    legend text of the bars (default: gettext('Estudiantes que vieron el video'))
 *     options.lineLegend   legend text of the line (default: gettext('Promedio de interacciones'))
 *     options.curve        D3 curve factory for the line (default d3.curveMonotoneX)
 *     options.lineHeadroom the right axis goes up to the highest value times this factor (default 1.05)
 *     options.visibleItems with more videos than this the chart scrolls sideways; the axes stay in view (default 20)
 *     options.showNames    show the video names (block_name) below the plot (default true)
 *     options.lmsBase      LMS host (with or without https://) to build the link of each video name
 *     options.courseId     course id used in the link: <lmsBase>/courses/<courseId>/jump_to/<block_id>
 *     options.nameLength   max characters of a video name; longer names end with "..." (default 20)
 *     options.tooltip      optional { show(event, html), move(event), hide() }
 *     options.ariaLabel    accessible description
 *     options.colors       partial override: bar, line, grid, axis, border. Any CSS color.
 *   defaultColors          the default colors; change them to restyle every chart at once
 *
 * i18n: user-facing texts go through gettext(); the msgid is in Spanish.
 */
(function (root) {
    'use strict';

    var TOOLTIP_ID = 'eol-grouped-bar-line-tooltip';

    var defaultColors = {
        bar: 'var(--tu-blue, #087db2)',      // students who watched: bars
        line: 'var(--tu-pink, #e377a8)',     // average interactions: line and dots
        link: 'var(--primary-color, #0075b4)',   // video names that are links
        grid: '#e6e6e6',
        axis: '#555555',
        border: '#c8c8c8'                    // borders of the header cells and separators between groups
    };

    var DEFAULTS = {
        plotHeight: 220,
        minStep: 16,
        barLabel: '',
        lineLabel: '',
        barLegend: null,
        lineLegend: null,
        curve: null,
        lineHeadroom: 1.05,
        visibleItems: 20,
        showNames: true,
        lmsBase: '',
        courseId: '',
        nameLength: 20,
        tooltip: null,
        ariaLabel: null,
        colors: {}
    };

    var CHAPTER_ROW = 36;      // px, up to 2 lines of text
    var SEQUENTIAL_ROW = 50;   // px, up to 3 lines of text
    var SEQUENTIAL_GAP = 4;    // px between sequentials
    var CHAPTER_GAP = 10;      // px between chapters
    var CHAR_WIDTH = 6.2;      // px per character at 11px, to fit text in a header cell

    /* ---------- data ---------- */

    // Object (or list) -> list of its values, in the order of the keys as they come.
    function valuesOf(collection) {
        if (!collection) { return []; }
        return Array.isArray(collection) ? collection : Object.keys(collection).map(function (key) {
            return collection[key];
        });
    }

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
            valuesOf(chapter.sequentials).forEach(function (sequential) {
                valuesOf(sequential.verticals).forEach(function (vertical) {
                    Object.keys(vertical.blocks || {}).forEach(function (blockKey) {
                        var block = vertical.blocks[blockKey];
                        var stats = Array.isArray(block.chart_data) ? block.chart_data[0] : block.chart_data;
                        stats = stats || {};
                        items.push({
                            path: keyPath(blockKey),
                            chapterId: chapter.chapter_id || chapterKey,
                            chapter: chapter.chapter_name,
                            sequentialId: sequential.sequential_id,
                            sequential: sequential.sequential_name,
                            vertical: vertical.vertical_name,
                            block: block.block_name,
                            blockId: block.block_id,
                            viewPercentage: Number(stats.view_percentage),
                            interactionAverage: Number(stats.interaction_average)
                        });
                    });
                });
            });
        });

        return items.sort(function (a, b) { return comparePaths(a.path, b.path); });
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

    /*
     * Splits a text in up to `maxLines` lines of at most `lineLength` characters, breaking at spaces.
     * What does not fit in the last line is cut with "...".
     */
    function wrapText(text, maxLines, lineLength) {
        var words = String(text || '').split(/\s+/).filter(Boolean);
        var lines = [];
        var line = '';

        for (var i = 0; i < words.length; i += 1) {
            if (lines.length === maxLines - 1) {
                var rest = (line ? line + ' ' : '') + words.slice(i).join(' ');
                lines.push(rest.length > lineLength ? rest.substring(0, Math.max(lineLength - 3, 1)) + '...' : rest);
                return lines;
            }
            var candidate = line ? line + ' ' + words[i] : words[i];
            if (candidate.length <= lineLength) {
                line = candidate;
            } else if (line) {
                lines.push(line);
                line = '';
                i -= 1;
            } else {
                lines.push(words[i].substring(0, Math.max(lineLength - 3, 1)) + '...');
            }
        }
        if (line) { lines.push(line); }
        return lines.length ? lines : [''];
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
                    chapterGroup: chapter, start: cursor, end: cursor };
                sequentials.push(sequential);
            }
            item.x = cursor;
            cursor += step;
            if (index === items.length - 1) {
                sequential.end = cursor;
                chapter.end = cursor;
            }
        });

        // Header cells (hStart/hEnd) have no space between them: each one grows to the middle of the gap.
        sequentials.forEach(function (group, index) {
            var previous = sequentials[index - 1];
            var next = sequentials[index + 1];
            group.hStart = previous ? (previous.end + group.start) / 2 : group.start;
            group.hEnd = next ? (group.end + next.start) / 2 : group.end;
        });
        chapters.forEach(function (group) {
            var own = sequentials.filter(function (sequential) { return sequential.chapterGroup === group; });
            group.hStart = own[0].hStart;
            group.hEnd = own[own.length - 1].hEnd;
        });

        return { width: cursor, chapters: chapters, sequentials: sequentials };
    }

    function draw(d3, container, items, options) {
        var colors = options.colors;
        var formatInteractions = d3.format('.2~f');
        var tooltip = options.tooltip || createTooltip();

        container.innerHTML = '';

        // The chart lives in its own scroll area, so the scrollbar and the legend stay outside of it.
        var scroller = d3.select(container).append('div')
            .attr('class', 'eol-chart-scroll')
            .attr('tabindex', '0')
            .attr('role', 'region')
            .attr('aria-label', gettext('Gráfico con desplazamiento horizontal'))
            .style('overflow-x', 'auto')
            .style('overflow-y', 'hidden');

        var margin = { top: CHAPTER_ROW + SEQUENTIAL_ROW + 6, right: 70, bottom: 20, left: 70 };

        // Video names (block_name) below the plot, vertical, cut after options.nameLength characters.
        var names = options.showNames ? items.map(function (item) {
            var name = String(item.block || '');
            return name.length > options.nameLength ? name.substring(0, options.nameLength) + '...' : name;
        }) : [];
        var hasNames = names.some(Boolean);
        var NAME_CHAR_WIDTH = 5.6;   // px per character at 11px
        if (hasNames) {
            margin.bottom += Math.ceil(d3.max(names, function (name) { return name.length; }) * NAME_CHAR_WIDTH) + 12;
        }
        var parentWidth = (container.parentElement && container.parentElement.clientWidth) ||
            container.clientWidth || 800;
        var innerMin = parentWidth - margin.left - margin.right;

        // Bars get all the width available; they never get narrower than minStep.
        var groups = layout(items, options.minStep);
        var gapsWidth = groups.width - items.length * options.minStep;
        var step = Math.max(options.minStep, (innerMin - gapsWidth) / items.length);
        // More than options.visibleItems videos: about that many fit in the box, the rest is reached by scrolling.
        if (items.length > options.visibleItems) {
            step = Math.max(options.minStep, Math.floor(innerMin / options.visibleItems));
        }
        groups = layout(items, step);

        var width = groups.width;
        var height = options.plotHeight;
        var barWidth = step * 0.7;

        var yBars = d3.scaleLinear().domain([0, 100]).range([height, 0]);
        var maxInteractions = d3.max(items, function (item) { return item.interactionAverage; });
        // Right axis: from 0 to the highest value + 5% (options.lineHeadroom), so the highest point
        // does not touch the top of the chart. No .nice(): it could round the top up to a farther value.
        var yLine = d3.scaleLinear()
            .domain([0, (maxInteractions > 0 ? maxInteractions : 1) * options.lineHeadroom])
            .range([height, 0]);

        var svg = scroller.append('svg')
            .attr('width', width + margin.left + margin.right)
            .attr('height', height + margin.top + margin.bottom)
            .attr('role', 'img')
            .attr('aria-label', options.ariaLabel || gettext('Gráfico de barras y líneas por capítulo y secuencia'));

        var plot = svg.append('g')
            .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

        var barTicks = [0, 25, 50, 75, 100];

        // Grid lines and left axis (bars, percentage, fixed 0-100)
        plot.append('g')
            .call(d3.axisLeft(yBars).tickValues(barTicks).tickSize(-width).tickFormat(''))
            .call(function (axis) {
                axis.select('.domain').remove();
                axis.selectAll('line').attr('stroke', colors.grid);
            });

        var leftAxisG = plot.append('g')
            .call(d3.axisLeft(yBars).tickValues(barTicks).tickFormat(function (value) { return value + '%'; }))
            .call(function (axis) {
                axis.selectAll('text').attr('fill', colors.axis).style('font-size', '12px');
            });

        // Right axis (line, average interactions)
        var rightAxisG = plot.append('g')
            .attr('transform', 'translate(' + width + ',0)')
            .call(d3.axisRight(yLine).ticks(5).tickFormat(d3.format(',~g')))
            .call(function (axis) {
                axis.selectAll('text').attr('fill', colors.axis).style('font-size', '12px');
            });

        plot.append('line')
            .attr('x1', 0).attr('x2', width).attr('y1', height).attr('y2', height)
            .attr('stroke', '#000');

        // Video names under each box/bar. With lmsBase + courseId + block_id each name is a link to the
        // video in the course: <lmsBase>/courses/<courseId>/jump_to/<block_id>. The full name is in the
        // tooltip and in the native title.
        function videoUrl(item) {
            var base = String(options.lmsBase || '').replace(/\/+$/, '');
            if (!base || !options.courseId || !item.blockId) { return null; }
            if (!/^https?:\/\//i.test(base)) { base = 'https://' + base; }   // LMS_BASE has no protocol
            return base + '/courses/' + encodeURI(options.courseId) + '/jump_to/' + encodeURI(item.blockId);
        }

        if (hasNames) {
            var nameLayer = plot.append('g').attr('class', 'video-names');
            items.forEach(function (item, index) {
                var url = videoUrl(item);
                var parent = nameLayer;
                if (url) {
                    parent = nameLayer.append('a')
                        .attr('href', url)
                        .attr('target', '_blank')
                        .attr('rel', 'noopener noreferrer')
                        .attr('aria-label', interpolate(gettext('Abrir el video "%(value)s" en una pestaña nueva'),
                            { value: item.block }))
                        .style('cursor', 'pointer');
                }
                var label = parent.append('text')
                    .attr('transform', 'translate(' + (item.x + step / 2 + 4) + ',' + (height + 8) + ') rotate(-90)')
                    .attr('text-anchor', 'end')
                    .attr('fill', url ? colors.link : colors.axis)
                    .style('font-size', '11px')
                    .style('text-decoration', url ? 'underline' : 'none')   // not only color: it is a link
                    .text(names[index]);
                label.append('title').text(item.block);
            });
        }

        // Axis titles
        if (options.barLabel) {
            svg.append('text')
                .attr('class', 'axis-title-left')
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
                .attr('class', 'axis-title-right')
                .attr('transform', 'rotate(90)')
                .attr('x', margin.top + height / 2)
                .attr('y', -(width + margin.left + margin.right) + 16)
                .attr('text-anchor', 'middle')
                .attr('fill', colors.axis)
                .style('font-size', '12px')
                .text(options.lineLabel);
        }

        /* --- Header: chapter row and sequential row --- */

        var header = svg.append('g').attr('transform', 'translate(' + margin.left + ',0)');

        function headerCells(cells, top, rowHeight, maxLines, className) {
            var cell = header.selectAll('.' + className)
                .data(cells)
                .enter().append('g')
                .attr('class', className);

            cell.append('rect')
                .attr('x', function (group) { return group.hStart; })
                .attr('y', top)
                .attr('width', function (group) { return group.hEnd - group.hStart; })
                .attr('height', rowHeight)
                .attr('fill', '#fff')
                .attr('stroke', colors.border);

            cell.each(function (group) {
                var cellWidth = group.hEnd - group.hStart;
                var lineLength = Math.floor((cellWidth - 6) / CHAR_WIDTH);
                var lines = lineLength >= 4 ? wrapText(group.name, maxLines, lineLength) : ['...'];
                var text = d3.select(this).append('text')
                    .attr('text-anchor', 'middle')
                    .attr('fill', '#222')
                    .style('font-size', '11px');
                var firstY = top + rowHeight / 2 - (lines.length - 1) * 6.5 + 4;
                lines.forEach(function (line, index) {
                    text.append('tspan')
                        .attr('x', group.hStart + cellWidth / 2)
                        .attr('y', firstY + index * 13)
                        .text(line);
                });
            });

            // The full name is shown on hover (headers cut long names).
            cell.append('rect')
                .attr('x', function (group) { return group.hStart; })
                .attr('y', top)
                .attr('width', function (group) { return group.hEnd - group.hStart; })
                .attr('height', rowHeight)
                .style('fill', 'transparent')
                .on('mouseover touchstart', function (event, group) {
                    tooltip.show(event, '<strong>' + escapeHtml(group.name) + '</strong>');
                })
                .on('mousemove touchmove', function (event) { tooltip.move(event); })
                .on('mouseout touchend', function () { tooltip.hide(); });
        }

        headerCells(groups.chapters, 0, CHAPTER_ROW, 2, 'chapter-cell');
        headerCells(groups.sequentials, CHAPTER_ROW, SEQUENTIAL_ROW, 3, 'sequential-cell');

        // Faint separators between sequentials, through the plot
        plot.selectAll('.sequential-separator')
            .data(groups.sequentials.slice(1))
            .enter().append('line')
            .attr('class', 'sequential-separator')
            .attr('x1', function (group) { return group.start - SEQUENTIAL_GAP / 2; })
            .attr('x2', function (group) { return group.start - SEQUENTIAL_GAP / 2; })
            .attr('y1', 0).attr('y2', height)
            .attr('stroke', colors.border).attr('stroke-dasharray', '2,3');

        /* --- Series: one bar and one line point per item (video) --- */

        function cx(item) { return item.x + step / 2; }

        // Bars: students who watched the video
        plot.selectAll('.bar')
            .data(items)
            .enter().append('rect')
            .attr('class', 'bar')
            .attr('x', function (item) { return item.x + (step - barWidth) / 2; })
            .attr('y', function (item) { return yBars(item.viewPercentage); })
            .attr('width', barWidth)
            .attr('height', function (item) { return height - yBars(item.viewPercentage); })
            .style('fill', colors.bar);

        // Line: average interactions (smooth, drawn over the bars)
        plot.append('path').datum(items)
            .attr('d', d3.line()
                .x(cx)
                .y(function (item) { return yLine(item.interactionAverage); })
                // curveMonotoneX never overshoots between points (no values below 0 between two zeros)
                .curve(options.curve || d3.curveMonotoneX))
            .style('fill', 'none').style('stroke', colors.line).style('stroke-width', 2.5);

        plot.selectAll('.interaction-dot')
            .data(items)
            .enter().append('circle')
            .attr('class', 'interaction-dot')
            .attr('cx', cx)
            .attr('cy', function (item) { return yLine(item.interactionAverage); })
            .attr('r', 3)
            .style('fill', colors.line);

        // Tooltip; an invisible column spans the whole height of each video slot.
        function tooltipHtml(item) {
            // Unit name in bold, then the video name (block_name) when there is one.
            var title = item.vertical || item.block;
            var video = item.block
                ? interpolate(gettext('Video: %(value)s'), { value: escapeHtml(item.block) }) + '<br>' : '';
            return '<strong>' + escapeHtml(title) + '</strong><br>' + video +
                escapeHtml(item.chapter) + '<br>' + escapeHtml(item.sequential) + '<br>' +
                interpolate(gettext('Estudiantes que vieron el video: %(value)s'),
                    { value: Math.round(item.viewPercentage) + '%' }) + '<br>' +
                interpolate(gettext('Promedio de interacciones: %(value)s'),
                    { value: formatInteractions(item.interactionAverage) });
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
         * Pinned axes: when the chart scrolls sideways, the axes and their titles stay in view.
         * They move with the scroll position, on top of a white panel that hides what passes below.
         */
        var svgWidth = width + margin.left + margin.right;
        var svgHeight = height + margin.top + margin.bottom;
        var panelFill = 'var(--eol-chart-bg, #fff)';

        var pinLeft = svg.append('g').attr('class', 'pinned-left');
        pinLeft.append('rect').attr('width', margin.left).attr('height', svgHeight).attr('fill', panelFill);
        pinLeft.node().appendChild(leftAxisG.node());
        leftAxisG.attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');
        svg.selectAll('.axis-title-left').each(function () { pinLeft.node().appendChild(this); });

        var pinRight = svg.append('g').attr('class', 'pinned-right');
        pinRight.append('rect').attr('x', margin.left + width).attr('width', margin.right)
            .attr('height', svgHeight).attr('fill', panelFill);
        pinRight.node().appendChild(rightAxisG.node());
        rightAxisG.attr('transform', 'translate(' + (margin.left + width) + ',' + margin.top + ')');
        svg.selectAll('.axis-title-right').each(function () { pinRight.node().appendChild(this); });

        function updatePins() {
            var scroll = scroller.node().scrollLeft;
            var scrolls = svgWidth > parentWidth + 1;
            pinLeft.attr('transform', 'translate(' + scroll + ',0)');
            pinRight.attr('transform', 'translate(' + (scrolls ? scroll + parentWidth - margin.right - margin.left - width : 0) + ',0)');
        }
        scroller.node().addEventListener('scroll', updatePins);
        updatePins();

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
        barItem.append('span').text(options.barLegend || gettext('Estudiantes que vieron el video'));

        var lineItem = legend.append('span').style('display', 'inline-flex').style('align-items', 'center').style('gap', '6px');
        var lineIcon = lineItem.append('svg').attr('width', 28).attr('height', 14).attr('aria-hidden', 'true');
        lineIcon.append('line').attr('x1', 0).attr('x2', 28).attr('y1', 7).attr('y2', 7)
            .style('stroke', colors.line).style('stroke-width', 2.5);
        lineIcon.append('circle').attr('cx', 14).attr('cy', 7).attr('r', 4).style('fill', colors.line);
        lineItem.append('span').text(options.lineLegend || gettext('Promedio de interacciones'));

        // Always-visible scrollbar (js/charts/chart_scrollbar.js), below the legend (it is appended last).
        // Without that script the native scrollbar of the scroll area is used.
        if (root.EOLChartScrollbar) { root.EOLChartScrollbar.attach(container, scroller.node()); }
    }

    function bindResize(container, redraw) {
        if (container.__eolGroupedBarLineResize) {
            root.removeEventListener('resize', container.__eolGroupedBarLineResize);
        }
        var timer = null;
        container.__eolGroupedBarLineResize = function () {
            clearTimeout(timer);
            timer = setTimeout(redraw, 150);
        };
        root.addEventListener('resize', container.__eolGroupedBarLineResize);
    }

    function render(d3, container, items, userOptions) {
        if (!container) { return; }

        var options = Object.assign({}, DEFAULTS, userOptions);
        options.colors = Object.assign({}, defaultColors, options.colors);

        draw(d3, container, items, options);
        bindResize(container, function () { draw(d3, container, items, options); });
    }

    root.EOLGroupedBarLine = {
        parseChapters: parseChapters,
        render: render,
        defaultColors: defaultColors
    };
})(typeof window !== 'undefined' ? window : globalThis);
