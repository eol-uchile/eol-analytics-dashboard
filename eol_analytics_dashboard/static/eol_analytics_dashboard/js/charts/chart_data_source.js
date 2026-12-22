/*
 * chart_data_source.js
 *
 * Data layer shared by the charts. It knows where the data comes from (API or local values)
 * and how to pick a course out of it. It knows nothing about D3 or about how a chart is drawn.
 *
 * Supported data formats (each week has the same shape in both):
 *   API (one course):   { "weeks": [ WEEK, ... ] }
 *   Chapters (one course, by section): { "unit": "hours", "chapters": [ CHAPTER, ... ] }
 *   Subsections: { "unit": "hours", "chapters": [ { "chapter_name", "sequentials": [ SEQUENTIAL, ... ] } ] }
 *   SEQUENTIAL = { "sequential_id", "sequential_name", "sequential_number", "chart_data": [ ... ] }
 *   (the label is sequential_name; the chapter name is kept in item.group)
 *   CHAPTER = { "block_id", "chapter_name", "chapter_number", "chart_data": [ { same five values } ] }
 *   Local (example_api.json, several courses; the course is picked by course_id):
 *                       { "courses": [ { "course_id": "...", "weeks": [ WEEK, ... ] } ] }
 *   WEEK = { "week_start_date": "03-08-2026", "week_number": 1,
 *            "chart_data": [ { "minimum", "first_quartile", "median", "third_quartile", "maximum" } ] }
 *   (the older names "week" and "order" are also accepted)
 *
 * Public API (window.EOLChartData):
 *   load(options)                  -> Promise of the raw data, or null when there is no data yet.
 *                                     options: { useApi, apiUrl, localChartData }
 *   getCourseWeeks(data, courseId) -> items ready for EOLBoxPlot.render(), sorted by "order".
 *   setState(container, state)     -> 'loading' | 'ready' | 'empty' | 'error' on the chart wrapper.
 *   setRetryHandler(container, fn) -> runs fn when the "retry" button of the wrapper is clicked.
 */
(function (root) {
    'use strict';

    /**
     * Loads the raw data from the API or from the local values.
     * Resolves null when there is nothing to show yet (no URL, HTTP 204 or 404).
     */
    function load(options) {
        options = options || {};

        if (!options.useApi) {
            var local = options.localChartData;
            if (typeof local === 'string') { local = JSON.parse(local); }
            return Promise.resolve(local || null);
        }

        if (!options.apiUrl) { return Promise.resolve(null); }

        return fetch(options.apiUrl, {
            credentials: 'same-origin',
            headers: { 'Accept': 'application/json' }
        }).then(function (response) {
            if (response.status === 204 || response.status === 404) { return null; }
            if (!response.ok) { throw new Error('HTTP ' + response.status); }
            return response.json();
        });
    }

    /**
     * Returns the list of raw weeks for a course, accepting the two supported shapes:
     *   - API (one course):  { "weeks": [ ... ] }  -> used as is, courseId is not needed
     *   - Local (many):      { "courses": [ { "course_id", "weeks": [ ... ] } ] }
     *                        -> the course is picked by courseId
     */
    function pickWeeks(data, courseId) {
        if (!data) { return []; }

        if (Array.isArray(data.weeks)) { return data.weeks; }

        // Chapters format (dedication by section): { "unit": "hours", "chapters": [ ... ] }
        // Sequentials format (dedication by subsection): each chapter holds a list of "sequentials".
        // They are flattened into one list; "group" keeps the chapter name for the tooltip.
        if (Array.isArray(data.chapters)) {
            var hasSequentials = data.chapters.some(function (chapter) {
                return Array.isArray(chapter.sequentials);
            });
            if (!hasSequentials) { return data.chapters; }

            var rows = [];
            data.chapters.forEach(function (chapter, chapterIndex) {
                // The chapter position goes first when sorting, so the sequential
                // numbers (which may restart in every chapter) never mix chapters.
                var chapterOrder = Number(chapter.chapter_number);
                if (!isFinite(chapterOrder)) { chapterOrder = chapterIndex; }
                (chapter.sequentials || []).forEach(function (sequential) {
                    rows.push(Object.assign(
                        { group: chapter.chapter_name, chapterOrder: chapterOrder },
                        sequential
                    ));
                });
            });
            return rows;
        }

        if (Array.isArray(data.courses)) {
            var course = data.courses.filter(function (item) {
                return item.course_id === courseId;
            })[0];
            return course && Array.isArray(course.weeks) ? course.weeks : [];
        }

        return [];
    }

    /**
     * Picks the weeks of one course and converts them to the generic box plot item format:
     *   { label, order, minimum, firstQuartile, median, thirdQuartile, maximum }
     * Returns an empty array when the course is not found. The values are used as they come.
     */
    function getCourseWeeks(data, courseId) {
        return pickWeeks(data, courseId).map(function (week, index) {
            var stats = Array.isArray(week.chart_data) ? week.chart_data[0] : week.chart_data;
            // Field names: current API uses week_start_date / week_number,
            // the older format used week / order. Both are accepted.
            // Chapters use chapter_name / chapter_number instead.
            var label = week.week_start_date !== undefined ? week.week_start_date : week.week;
            if (week.chapter_name !== undefined) { label = week.chapter_name; }
            // Subsections show the sequential name; the chapter name goes to "group".
            if (week.sequential_name !== undefined) { label = week.sequential_name; }
            var order = Number(week.week_number !== undefined ? week.week_number : week.order);
            if (week.chapter_number !== undefined) { order = Number(week.chapter_number); }
            if (week.sequential_number !== undefined) { order = Number(week.sequential_number); }
            return {
                label: label,
                group: week.group,
                // Id used to link the label to the course (sequential_id for subsections).
                blockId: week.sequential_id !== undefined ? week.sequential_id : week.block_id,
                order: isFinite(order) ? order : index,
                chapterOrder: week.chapterOrder !== undefined ? week.chapterOrder : 0,
                minimum: Number(stats.minimum),
                firstQuartile: Number(stats.first_quartile),
                median: Number(stats.median),
                thirdQuartile: Number(stats.third_quartile),
                maximum: Number(stats.maximum)
            };
        }).sort(function (a, b) {
            // First by chapter (only set for subsections), then by the item number.
            if (a.chapterOrder !== b.chapterOrder) { return a.chapterOrder - b.chapterOrder; }
            return a.order - b.order;
        });
    }

    /* ---------- UI state of a chart (works with _chart_body.html) ---------- */

    function wrapperOf(container) {
        return container && container.closest ? container.closest('.chart-scroll-wrap') : null;
    }

    function setState(container, state) {
        var wrapper = wrapperOf(container);
        if (!wrapper) { return; }
        wrapper.setAttribute('data-state', state);
        wrapper.setAttribute('aria-busy', state === 'loading' ? 'true' : 'false');
    }

    function setRetryHandler(container, handler) {
        var wrapper = wrapperOf(container);
        var button = wrapper && wrapper.querySelector('.chart-retry');
        if (button) { button.onclick = handler; }
    }

    root.EOLChartData = {
        load: load,
        getCourseWeeks: getCourseWeeks,
        setState: setState,
        setRetryHandler: setRetryHandler
    };
})(typeof window !== 'undefined' ? window : globalThis);
