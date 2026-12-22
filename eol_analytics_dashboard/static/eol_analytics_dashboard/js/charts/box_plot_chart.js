/*
 * box_plot_chart.js
 *
 * Reusable box-and-whisker chart renderer (D3 v7).
 * It only draws. It does not fetch data, pick a course or manage loading states: see
 * chart_data_source.js for that.
 *
 * Input items (one box per item, in the order given):
 *   { label, minimum, firstQuartile, median, thirdQuartile, maximum }
 * The values are drawn as they come: the data is expected to be clean (no outliers).
 *
 * Public API (window.EOLBoxPlot):
 *   render(d3, container, items, options)
 *     options.height     chart height in px (default 360)
 *     options.yLabel     y axis title; pass it already translated, e.g. gettext('Horas ...')
 *     options.ariaLabel  accessible description; defaults to a translated generic text
 *     options.longLabelLength  AUTOMATIC long labels: when any x axis label has more characters than
 *                        this (default 20), all labels become vertical, in up to 2 lines of
 *                        labelLineLength characters, and what does not fit is cut with "..."
 *                        (example: "Sem 7. El modelo de" / "negocios - 1ª p..."). null disables it.
 *     options.labelLines      force the number of lines (default: 2 for long labels, 1 otherwise).
 *                        With more than one line the labels are wrapped by words.
 *     options.labelLineLength max characters per line when wrapping (default 20)
 *     options.labelRotation   force the angle in degrees, e.g. -90 for vertical (default: -90 for long
 *                        labels; otherwise automatic, slanted only when
 *                        the bands are narrow). Use -90 for vertical labels.
 *     options.labelMaxLength  longer x axis labels are cut with "..." (default 18); the tooltip
 *                        always shows the full label
 *     options.tooltip    optional { show(event, html), move(event), hide() }, e.g. the dashboard helpers
 *                        showTooltip / moveTooltip / hideTooltip. By default a .d3-tooltip element
 *                        is created. It lists the five values of the box.
 *     options.colors     partial override of the colors: boxLower, boxUpper, median,
 *                        whisker, grid, axis
 *     options.lmsBase / options.courseId  when both are set, each x axis label with a block id
 *                        (sequential_id) becomes a link to <lmsBase>/courses/<courseId>/jump_to/<id>
 *     options.hoursAxis    y axis in hours: pass EOLDashboard.hoursAxis (function(maxHours) -> { max, ticks }).
 *                        The ticks go at round times (e.g. every 30 min, 1 h, 2 h) and the labels use
 *                        options.valueFormat, so the axis and the tooltip share the format
 *     options.valueFormat  function(value) -> text for the five values of the tooltip (default: up to 2
 *                        decimals). For hours use EOLDashboard.formatHours ("01:30")
 *   defaultColors        the default colors; change them to restyle every chart at once
 *
 * i18n: user-facing texts go through gettext(). The msgid is in Spanish; the translation comes
 * from Django's JavaScript catalog (window.gettext). Without the catalog the msgid is shown.
 */
(function (root) {
    'use strict';

    var defaultColors = {
        boxLower: '#00acc1',   // box part between Q1 and the median
        boxUpper: '#80deea',   // box part between the median and Q3
        median: '#006064',
        whisker: '#37474f',
        grid: '#e6e6e6',
        axis: '#555555',
        link: 'var(--primary-color, #0075b4)'   // x axis labels that are links
    };

    var DEFAULTS = {
        height: 360,
        yLabel: '',
        valueFormat: null,
        hoursAxis: null,
        lmsBase: '',
        courseId: '',
        ariaLabel: null,
        tooltip: null,
        labelMaxLength: 20,
        longLabelLength: 20,
        labelLines: null,
        labelLineLength: 20,
        labelRotation: null,
        colors: {}
    };

    var TOOLTIP_ID = 'eol-box-plot-tooltip';

    /* ---------- i18n helpers ---------- */

    // Resolved at call time so the catalog can be loaded after this file.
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

    /*
     * Splits a label in up to `maxLines` lines of at most `lineLength` characters, breaking at spaces.
     * What does not fit in the last line is cut with "...".
     * Example (2 lines, 20 characters): "Sem 7. El modelo de" / "negocios - 1ª p..."
     */
    function wrapLabel(label, maxLines, lineLength) {
        var words = String(label).split(/\s+/).filter(Boolean);
        var lines = [];
        var line = '';

        for (var i = 0; i < words.length; i += 1) {
            if (lines.length === maxLines - 1) {
                // Last line: everything that is left, cut with "..." when it does not fit.
                var rest = (line ? line + ' ' : '') + words.slice(i).join(' ');
                lines.push(rest.length > lineLength ? rest.substring(0, lineLength - 3) + '...' : rest);
                return lines;
            }
            var candidate = line ? line + ' ' + words[i] : words[i];
            if (candidate.length <= lineLength) {
                line = candidate;
            } else if (line) {
                lines.push(line);
                line = '';
                i -= 1;                 // try the same word on the next line
            } else {
                line = words[i];        // a single word longer than a line: it is cut at the end
                lines.push(line.substring(0, lineLength));
                line = '';
            }
        }
        if (line) { lines.push(line); }
        return lines.length ? lines : [''];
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
        var formatNumber = options.valueFormat || d3.format('.2~f');
        var tooltip = options.tooltip || createTooltip();

        container.innerHTML = '';

        var width = Math.max(container.clientWidth, 320);
        var margin = { top: 16, right: 16, bottom: 40, left: options.yLabel ? 64 : 48 };

        // Y axis in hours: round-time ticks. Its labels ("00:30", "1000:00") are wider than numbers,
        // so the left margin grows with the longest one.
        var minValue = d3.min(items, function (item) { return item.minimum; });
        var maxValue = d3.max(items, function (item) { return item.maximum; });
        var hoursScale = typeof options.hoursAxis === 'function' && typeof options.valueFormat === 'function' && minValue >= 0
            ? options.hoursAxis(maxValue) : null;
        var hoursAxis = !!hoursScale;
        var hoursMax = hoursAxis ? hoursScale.max : null;
        var yTickValues = hoursAxis ? hoursScale.ticks : null;
        if (hoursAxis) {
            var tickWidth = widestTickLabel(d3, container, yTickValues, options.valueFormat);
            margin.left = Math.max(margin.left, (options.yLabel ? 30 : 6) + 9 + tickWidth + 4);
        }
        var innerWidth = width - margin.left - margin.right;

        // One band per item: the label is the category shown on the x axis.
        var x = d3.scaleBand()
            .domain(items.map(function (item) { return item.label; }))
            .range([0, innerWidth])
            .padding(0.35);

        // Slanted labels when the bands are too narrow to hold them horizontally.
        var rotateLabels = x.step() < 64;
        var longestLabel = d3.max(items, function (item) {
            return Math.min(String(item.label).length, options.labelMaxLength);
        }) || 0;
        margin.bottom = rotateLabels ? Math.max(72, Math.ceil(longestLabel * 4.5) + 20) : 40;

        // Wrapped and/or fixed-angle labels (e.g. vertical, two lines of up to 20 characters)
        var hasLongLabels = options.longLabelLength !== null && options.longLabelLength !== undefined &&
            items.some(function (item) { return String(item.label).length > options.longLabelLength; });
        var maxLines = options.labelLines || (hasLongLabels ? 2 : 1);
        var angleSetting = options.labelRotation !== null && options.labelRotation !== undefined
            ? options.labelRotation
            : (hasLongLabels ? -90 : null);
        var wrapped = maxLines > 1;
        var customAngle = angleSetting !== null;
        var labelLines = {};
        if (wrapped || customAngle) {
            var longestLine = 0;
            items.forEach(function (item) {
                var lines = wrapped
                    ? wrapLabel(item.label, maxLines, options.labelLineLength)
                    : [String(item.label).length > options.labelMaxLength
                        ? String(item.label).substring(0, options.labelMaxLength - 1) + '...'
                        : String(item.label)];
                labelLines[item.label] = lines;
                lines.forEach(function (line) { longestLine = Math.max(longestLine, line.length); });
            });
            var angle = customAngle ? Math.abs(angleSetting) : 0;
            var textExtent = angle === 0
                ? 14 * maxLines
                : Math.ceil(longestLine * 6.2 * Math.sin(angle * Math.PI / 180) + 14 * maxLines * Math.cos(angle * Math.PI / 180));
            margin.bottom = Math.max(40, textExtent + 24);
            rotateLabels = false;   // the angle is applied below
        }
        var innerHeight = options.height - margin.top - margin.bottom;

        // The y domain covers every whisker, from the lowest minimum to the highest maximum.
        var yMin = d3.min(items, function (item) { return item.minimum; });
        var yMax = d3.max(items, function (item) { return item.maximum; });
        var y = d3.scaleLinear()
            .domain([yMin >= 0 ? 0 : yMin, hoursAxis ? hoursMax : yMax])
            .range([innerHeight, 0]);
        if (!hoursAxis) { y.nice(); }

        function leftAxis() {
            var axis = d3.axisLeft(y);
            return hoursAxis ? axis.tickValues(yTickValues) : axis.ticks(6);
        }

        var svg = d3.select(container).append('svg')
            .attr('width', width)
            .attr('height', options.height)
            .attr('role', 'img')
            .attr('aria-label', options.ariaLabel || gettext('Gráfico de cajas por semana'));

        var plot = svg.append('g')
            .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

        // Grid lines
        plot.append('g')
            .call(leftAxis().tickSize(-innerWidth).tickFormat(''))
            .call(function (axis) {
                axis.select('.domain').remove();
                axis.selectAll('line').attr('stroke', colors.grid);
            });

        // Axes
        var bottomAxis = plot.append('g')
            .attr('transform', 'translate(0,' + innerHeight + ')')
            .call(d3.axisBottom(x).tickSizeOuter(0).tickFormat(function (label) {
                label = String(label);
                return label.length > options.labelMaxLength
                    ? label.substring(0, options.labelMaxLength - 1) + '...'
                    : label;
            }))
            .call(function (axis) {
                axis.selectAll('text').attr('fill', colors.axis).style('font-size', '12px');
                if (rotateLabels) {
                    axis.selectAll('text')
                        .attr('transform', 'rotate(-45)')
                        .style('text-anchor', 'end');
                }

                if (wrapped || customAngle) {
                    var angle = customAngle ? angleSetting : 0;
                    var lineHeight = 1.1;   // em
                    axis.selectAll('.tick text').each(function (label) {
                        var text = d3.select(this);
                        var lines = labelLines[label] || [String(label)];
                        text.text(null)
                            .attr('transform', angle ? 'rotate(' + angle + ')' : null)
                            .style('text-anchor', angle ? 'end' : 'middle')
                            .attr('x', 0)
                            .attr('y', 0)
                            .attr('dy', null);
                        // The block of lines is centered on the tick: the first line is moved up
                        // by half of the block height (in the rotated frame "up" is sideways).
                        lines.forEach(function (line, index) {
                            text.append('tspan')
                                .attr('x', angle ? -9 : 0)
                                .attr('dy', index === 0
                                    ? (0.35 - (lines.length - 1) * lineHeight / 2) + 'em'
                                    : lineHeight + 'em')
                                .text(line);
                        });
                        if (!angle) { text.attr('y', 9); }
                    });
                }
            });

        // Links: each label with a block id goes to that subsection in the course. The name stays the same;
        // it is underlined and colored so it is not only the color that says "link".
        if (options.lmsBase && options.courseId) {
            var itemByLabel = {};
            items.forEach(function (item) { itemByLabel[item.label] = item; });
            bottomAxis.selectAll('.tick text').each(function (label) {
                var item = itemByLabel[label];
                var url = item && jumpUrl(options.lmsBase, options.courseId, item.blockId);
                if (!url) { return; }
                var text = this;
                var link = document.createElementNS('http://www.w3.org/2000/svg', 'a');
                link.setAttribute('href', url);
                link.setAttribute('target', '_blank');
                link.setAttribute('rel', 'noopener noreferrer');
                link.setAttribute('aria-label',
                    interpolate(gettext('Abrir la subsección "%(value)s" en una pestaña nueva'), { value: String(label) }));
                text.parentNode.insertBefore(link, text);
                link.appendChild(text);
                d3.select(text)
                    .attr('fill', colors.link)
                    .style('text-decoration', 'underline')
                    .style('cursor', 'pointer');
            });
        }

        plot.append('g')
            .call(leftAxis().tickFormat(hoursAxis ? options.valueFormat : null))
            .call(function (axis) {
                axis.selectAll('text').attr('fill', colors.axis).style('font-size', '12px');
            });

        if (options.yLabel) {
            svg.append('text')
                .attr('transform', 'rotate(-90)')
                .attr('x', -(margin.top + innerHeight / 2))
                .attr('y', 16)
                .attr('text-anchor', 'middle')
                .attr('fill', colors.axis)
                .style('font-size', '12px')
                .text(options.yLabel);
        }

        /* --- Box plot anatomy: one group per item, built from its five-number summary --- */

        var bandWidth = x.bandwidth();
        var center = bandWidth / 2;
        var capHalf = bandWidth * 0.25;

        var boxes = plot.selectAll('.box')
            .data(items)
            .enter().append('g')
            .attr('class', 'box')
            .attr('transform', function (item) { return 'translate(' + x(item.label) + ',0)'; });

        // Whiskers: one vertical line from the minimum to the maximum...
        boxes.append('line')
            .attr('x1', center).attr('x2', center)
            .attr('y1', function (item) { return y(item.maximum); })
            .attr('y2', function (item) { return y(item.minimum); })
            .attr('stroke', colors.whisker);

        // ...and a short horizontal cap at each end.
        ['maximum', 'minimum'].forEach(function (key) {
            boxes.append('line')
                .attr('x1', center - capHalf).attr('x2', center + capHalf)
                .attr('y1', function (item) { return y(item[key]); })
                .attr('y2', function (item) { return y(item[key]); })
                .attr('stroke', colors.whisker);
        });

        // Box: spans Q1 to Q3, split in two rectangles at the median.
        boxes.append('rect')
            .attr('x', 0).attr('width', bandWidth)
            .attr('y', function (item) { return y(item.median); })
            .attr('height', function (item) { return Math.max(y(item.firstQuartile) - y(item.median), 0); })
            .attr('fill', colors.boxLower);

        boxes.append('rect')
            .attr('x', 0).attr('width', bandWidth)
            .attr('y', function (item) { return y(item.thirdQuartile); })
            .attr('height', function (item) { return Math.max(y(item.median) - y(item.thirdQuartile), 0); })
            .attr('fill', colors.boxUpper);

        // Median line across the box
        boxes.append('line')
            .attr('x1', 0).attr('x2', bandWidth)
            .attr('y1', function (item) { return y(item.median); })
            .attr('y2', function (item) { return y(item.median); })
            .attr('stroke', colors.median)
            .attr('stroke-width', 2);

        // Tooltip with the five values. An invisible column spans the whole height of each band
        // (on top of everything), so hovering anywhere over the box, its whiskers or the empty
        // space above and below it shows the values.
        function tooltipHtml(item) {
            // Subsections also show the chapter they belong to (item.group).
            var group = item.group ? escapeHtml(item.group) + '<br>' : '';
            return '<strong>' + escapeHtml(item.label) + '</strong><br>' + group + [
                interpolate(gettext('Máximo: %(value)s'), { value: formatNumber(item.maximum) }),
                interpolate(gettext('Tercer cuartil: %(value)s'), { value: formatNumber(item.thirdQuartile) }),
                interpolate(gettext('Mediana: %(value)s'), { value: formatNumber(item.median) }),
                interpolate(gettext('Primer cuartil: %(value)s'), { value: formatNumber(item.firstQuartile) }),
                interpolate(gettext('Mínimo: %(value)s'), { value: formatNumber(item.minimum) })
            ].join('<br>');
        }

        var pad = (x.step() - bandWidth) / 2;
        boxes.append('rect')
            .attr('class', 'hover-column')
            .attr('x', -pad)
            .attr('y', 0)
            .attr('width', x.step())
            .attr('height', innerHeight)
            .style('fill', 'transparent')
            .style('cursor', 'pointer')
            .on('mouseover touchstart', function (event, item) { tooltip.show(event, tooltipHtml(item)); })
            .on('mousemove touchmove', function (event) { tooltip.move(event); })
            .on('mouseout touchend', function () { tooltip.hide(); });
    }

    // Redraws the chart when the window is resized (one listener per container).
    function bindResize(container, redraw) {
        if (container.__eolBoxPlotResize) {
            root.removeEventListener('resize', container.__eolBoxPlotResize);
        }
        var timer = null;
        container.__eolBoxPlotResize = function () {
            clearTimeout(timer);
            timer = setTimeout(redraw, 150);
        };
        root.addEventListener('resize', container.__eolBoxPlotResize);
    }

    /* ---------- entry point ---------- */

    function render(d3, container, items, userOptions) {
        if (!container) { return; }

        var options = Object.assign({}, DEFAULTS, userOptions);
        options.colors = Object.assign({}, defaultColors, options.colors);

        draw(d3, container, items, options);
        bindResize(container, function () { draw(d3, container, items, options); });
    }

    root.EOLBoxPlot = {
        render: render,
        defaultColors: defaultColors
    };
})(typeof window !== 'undefined' ? window : globalThis);
