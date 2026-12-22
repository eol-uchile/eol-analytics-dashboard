/*
 * Scrollbar that is always visible, for the charts that scroll sideways.
 *
 * Many browsers (Firefox on Linux, Safari/Chrome on macOS) draw overlay scrollbars that only appear
 * on hover, so a thin bar of our own is drawn under the chart. It follows the scroll position and can
 * be dragged or clicked. The native scrollbar of the scroll area is hidden with CSS (.eol-chart-scroll).
 *
 *   EOLChartScrollbar.attach(container, scroller)
 *     container  element that holds the scroll area; the bar is appended at its end, so call this
 *                before adding anything that must go below the bar (e.g. the legend)
 *     scroller   the element with overflow-x: auto
 *
 * Looks (height, colors, radius) are in the CSS: .eol-scrollbar (track) and .eol-scrollbar-thumb
 * (thumb), see analytics_dashboard_tabs.css. Only what depends on the scroll position is set here.
 */
(function (root) {
    'use strict';

    var MIN_THUMB = 30;   // px

    function attach(container, scroller) {
        var track = document.createElement('div');
        var thumb = document.createElement('div');

        track.className = 'eol-scrollbar';
        thumb.className = 'eol-scrollbar-thumb';
        track.setAttribute('aria-hidden', 'true');
        track.style.position = 'relative';
        track.style.display = 'none';
        thumb.style.position = 'absolute';
        thumb.style.top = '0';
        thumb.style.left = '0';
        thumb.style.height = '100%';
        thumb.style.touchAction = 'none';
        track.appendChild(thumb);
        container.appendChild(track);

        function metrics() {
            var scrollable = scroller.scrollWidth - scroller.clientWidth;
            var trackWidth = track.clientWidth;
            var thumbWidth = Math.max(MIN_THUMB, trackWidth * scroller.clientWidth / scroller.scrollWidth);
            return { scrollable: scrollable, free: trackWidth - thumbWidth, thumbWidth: thumbWidth };
        }

        function update() {
            // Nothing to scroll: no bar.
            if (scroller.scrollWidth <= scroller.clientWidth + 1) { track.style.display = 'none'; return; }
            track.style.display = 'block';
            var m = metrics();
            thumb.style.width = m.thumbWidth + 'px';
            thumb.style.left = (m.free > 0 ? scroller.scrollLeft / m.scrollable * m.free : 0) + 'px';
        }

        scroller.addEventListener('scroll', update);

        // Drag the thumb
        thumb.addEventListener('pointerdown', function (event) {
            event.preventDefault();
            event.stopPropagation();
            var startX = event.clientX;
            var startLeft = scroller.scrollLeft;
            thumb.setPointerCapture(event.pointerId);

            function move(moveEvent) {
                var m = metrics();
                if (m.free > 0) {
                    scroller.scrollLeft = startLeft + (moveEvent.clientX - startX) * m.scrollable / m.free;
                }
            }
            function stop() {
                thumb.removeEventListener('pointermove', move);
                thumb.removeEventListener('pointerup', stop);
                thumb.removeEventListener('pointercancel', stop);
            }
            thumb.addEventListener('pointermove', move);
            thumb.addEventListener('pointerup', stop);
            thumb.addEventListener('pointercancel', stop);
        });

        // Click on the track: the thumb goes to that point.
        track.addEventListener('click', function (event) {
            if (event.target !== track) { return; }
            var m = metrics();
            if (m.free > 0) {
                scroller.scrollLeft = (event.offsetX - m.thumbWidth / 2) / m.free * m.scrollable;
            }
        });

        update();
    }

    root.EOLChartScrollbar = { attach: attach };
})(typeof window !== 'undefined' ? window : globalThis);
