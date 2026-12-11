(function () {
    "use strict";

    const mount = document.querySelector("[data-experience-timeline]");
    if (!mount) return;

    function fetchResource(url, responseType) {
        return fetch(url).then(response => {
            if (!response.ok) {
                throw new Error(`Failed to load ${url}: ${response.status}`);
            }
            return responseType === "json" ? response.json() : response.text();
        });
    }

    function parseDate(value, field) {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            throw new Error(`Timeline event has an invalid ${field} date: ${value}`);
        }

        const [year, month, day] = value.split("-").map(Number);
        const date = new Date(year, month - 1, day, 12);
        if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
            throw new Error(`Timeline event has an invalid ${field} date: ${value}`);
        }
        return date;
    }

    function makeElement(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    }

    function formatDate(date) {
        return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    }

    function parseMonthDate(value) {
        const match = /^([A-Za-z]+)\.?\.?\s+(\d{4})$/.exec(value.trim());
        if (!match) throw new Error(`Timeline note has an invalid date: ${value}`);
        const months = ["jan", "feb", "march", "april", "may", "june", "july", "aug", "sep", "oct", "nov", "dec"];
        let monthIndex = months.indexOf(match[1].toLowerCase());
        if (match[1].toLowerCase() === "sept") monthIndex = 8;
        if (monthIndex < 0) throw new Error(`Timeline note has an invalid month: ${value}`);
        return new Date(Number(match[2]), monthIndex, 1, 12);
    }

    function parseNews(text) {
        const template = document.createElement("template");
        const news = [];
        text.split(/\r?\n/).filter(line => line.trim()).forEach(line => {
            template.innerHTML = line;
            const item = template.content.querySelector(".news-item") || template.content.firstElementChild;
            if (!item) return;
            const match = /^\s*\(([^)]+)\)\s*/.exec(item.textContent);
            if (!match) return;
            const info = item.textContent.replace(match[0], "").trim();
            if (info) news.push({ date: parseMonthDate(match[1]), info });
        });
        return news;
    }

    function showError(error) {
        mount.replaceChildren(makeElement("p", "timeline-status", `The experience timeline couldn't load: ${error.message}`));
        console.error(error);
    }

    function renderTimeline(events, awards, news) {
        if (!Array.isArray(events) || events.length === 0) {
            throw new Error("Timeline data must be a non-empty array.");
        }

        const root = mount.querySelector(".experience-timeline");
        const scroll = mount.querySelector("[data-timeline-scroll]");
        const canvas = mount.querySelector("[data-timeline-canvas]");
        const axis = mount.querySelector("[data-timeline-axis]");
        const grid = mount.querySelector("[data-timeline-grid]");
        const lanes = mount.querySelector("[data-timeline-lanes]");
        const detail = mount.querySelector("[data-timeline-detail]");
        if (!root || !scroll || !canvas || !axis || !grid || !lanes || !detail) {
            throw new Error("Timeline markup is missing a required element.");
        }

        let activeMarker = null;
        let isPinned = false;

        function closeDetail() {
            if (activeMarker) activeMarker.setAttribute("aria-expanded", "false");
            activeMarker = null;
            isPinned = false;
            detail.hidden = true;
            detail.replaceChildren();
        }

        function positionDetail(marker) {
            const markerRect = marker.getBoundingClientRect();
            const detailRect = detail.getBoundingClientRect();
            const left = Math.max(8, Math.min(
                markerRect.left + markerRect.width / 2 - detailRect.width / 2,
                document.documentElement.clientWidth - detailRect.width - 8
            ));
            let top = markerRect.bottom + 8;
            if (top + detailRect.height > window.innerHeight - 8) {
                top = markerRect.top - detailRect.height - 8;
            }
            top = Math.max(8, Math.min(top, window.innerHeight - detailRect.height - 8));
            detail.style.left = `${left}px`;
            detail.style.top = `${top}px`;
        }

        function showDetail(event, marker) {
            if (activeMarker === marker) return;
            if (activeMarker) activeMarker.setAttribute("aria-expanded", "false");

            activeMarker = marker;
            isPinned = false;
            marker.setAttribute("aria-expanded", "true");
            detail.replaceChildren();

            const copy = makeElement("div", "timeline-detail-copy");
            let dateLabel;
            if (event.end === null) {
                dateLabel = `${formatDate(event.startDate)} – Present`;
            } else if (event.startDate.getTime() === event.endDate.getTime()) {
                dateLabel = formatDate(event.startDate);
            } else {
                dateLabel = `${formatDate(event.startDate)} – ${formatDate(event.endDate)}`;
            }
            copy.append(makeElement("span", "timeline-date", dateLabel));
            copy.append(makeElement("h3", "", event.title));
            copy.append(makeElement("p", "", event.info));
            detail.append(copy);

            if (event.image) {
                const image = makeElement("img");
                image.src = event.image;
                image.alt = typeof event.imageAlt === "string" ? event.imageAlt : "";
                detail.append(image);
            }

            detail.hidden = false;
            positionDetail(marker);
        }

        function repositionDetail() {
            if (activeMarker && !detail.hidden) positionDetail(activeMarker);
        }

        let idleResumeAt = 0;
        function startIdleScroll() {
            if (reduceMotion) return;

            let lastFrameTime = 0;
            let direction = scroll.scrollLeft >= scroll.scrollWidth - scroll.clientWidth - 1 ? -1 : 1;
            function animate(timestamp) {
                if (!lastFrameTime) lastFrameTime = timestamp;
                const elapsed = Math.min(timestamp - lastFrameTime, 50);
                lastFrameTime = timestamp;

                const interacting = scroll.matches(":hover") ||
                    scroll.contains(document.activeElement) ||
                    activeMarker !== null;
                if (interacting) idleResumeAt = timestamp + 1800;

                if (!interacting && timestamp >= idleResumeAt) {
                    const maxScroll = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
                    const nextPosition = scroll.scrollLeft + direction * elapsed * 0.01;
                    if (nextPosition >= maxScroll) {
                        scroll.scrollLeft = maxScroll;
                        direction = -1;
                    } else if (nextPosition <= 0) {
                        scroll.scrollLeft = 0;
                        direction = 1;
                    } else {
                        scroll.scrollLeft = nextPosition;
                    }
                }

                window.requestAnimationFrame(animate);
            }

            window.requestAnimationFrame(animate);
        }

        const today = new Date();
        today.setHours(12, 0, 0, 0);
        const parsedEvents = events.map(event => {
            if (!event || typeof event.title !== "string" || !event.title.trim() ||
                typeof event.info !== "string" || !event.info.trim()) {
                throw new Error("Each timeline event needs a title and info.");
            }
            const start = parseDate(event.start, "start");
            const end = event.end === null ? today : parseDate(event.end, "end");
            if (end < start) {
                throw new Error(`Timeline event "${event.title}" ends before it starts.`);
            }
            if (event.image !== undefined && typeof event.image !== "string") {
                throw new Error(`Timeline event "${event.title}" has an invalid image path.`);
            }
            const color = event.color === undefined ? "#6f42c1" : event.color;
            const colorProbe = document.createElement("span");
            if (!Number.isInteger(event.row) || event.row < 1) {
                throw new Error(`Timeline event "${event.title}" needs a positive integer row.`);
            }
            if (typeof color !== "string" || !color.trim()) {
                throw new Error(`Timeline event "${event.title}" has an invalid color.`);
            }
            colorProbe.style.color = color;
            if (!colorProbe.style.color) {
                throw new Error(`Timeline event "${event.title}" has an invalid color: ${color}`);
            }
            return { ...event, color, startDate: start, endDate: end };
        }).sort((a, b) => a.startDate - b.startDate || b.endDate - a.endDate);

        const noteDates = [
            ...news.map(item => item.date),
            ...awards.map(item => parseDate(item.date, "award date"))
        ];
        const firstDate = new Date(Math.min(
            ...parsedEvents.map(event => event.startDate.getTime()),
            ...noteDates.map(date => date.getTime())
        ));
        const lastDate = new Date(Math.max(
            today.getTime(),
            ...parsedEvents.map(event => event.endDate.getTime()),
            ...noteDates.map(date => date.getTime())
        ));
        const millisecondsPerDay = 24 * 60 * 60 * 1000;
        const pixelsPerDay = 1.8;
        const edgePadding = 40;
        const laneCount = Math.max(...parsedEvents.map(event => event.row));
        const dateSpan = Math.max(1, (lastDate - firstDate) / millisecondsPerDay);
        const dateWidth = dateSpan * pixelsPerDay;
        const canvasWidth = Math.ceil(dateWidth + edgePadding * 2);

        canvas.style.width = `${canvasWidth}px`;
        axis.replaceChildren();
        grid.replaceChildren();
        lanes.replaceChildren();
        for (let index = 0; index < laneCount; index++) {
            lanes.append(makeElement("div", "timeline-lane"));
        }
        const notesLane = makeElement("div", "timeline-lane timeline-notes-lane");
        lanes.append(notesLane);

        function xPosition(date) {
            return edgePadding + ((date - firstDate) / millisecondsPerDay) * pixelsPerDay;
        }

        const ticks = [firstDate];
        const firstYear = firstDate.getFullYear();
        const lastYear = lastDate.getFullYear();
        for (let year = firstYear; year <= lastYear; year++) {
            for (const month of [0, 6]) {
                const tickDate = new Date(year, month, 1, 12);
                if (tickDate > firstDate && tickDate < lastDate) ticks.push(tickDate);
            }
        }
        if (lastDate - ticks[ticks.length - 1] > 120 * millisecondsPerDay) ticks.push(lastDate);

        ticks.forEach((date, index) => {
            const left = xPosition(date);
            const tick = makeElement("span", "timeline-tick");
            tick.style.left = `${left}px`;
            axis.append(tick);

            const label = makeElement("span", `timeline-tick-label${index === 0 ? " is-first" : ""}`, formatDate(date));
            label.style.left = `${left}px`;
            axis.append(label);

            const gridline = makeElement("div", "timeline-gridline");
            gridline.style.left = `${left}px`;
            grid.append(gridline);
        });

        const zIndexByEvent = new Map();
        for (let row = 1; row <= laneCount; row++) {
            const rowEvents = parsedEvents
                .filter(event => event.row === row)
                .sort((a, b) => (b.endDate - b.startDate) - (a.endDate - a.startDate));
            rowEvents.forEach((event, index) => {
                zIndexByEvent.set(event, index + 1);
            });
        }

        parsedEvents.forEach(event => {
            const startX = xPosition(event.startDate);
            const endX = xPosition(event.endDate);
            const lane = lanes.children[event.row - 1];
            const eventBar = makeElement("div", "timeline-event");
            eventBar.style.left = `${startX}px`;
            eventBar.style.width = `${Math.max(3, endX - startX)}px`;
            eventBar.style.zIndex = String(zIndexByEvent.get(event));
            eventBar.style.setProperty("--event-color", event.color);

            const duration = makeElement("div", "timeline-duration");
            duration.setAttribute("aria-hidden", "true");
            eventBar.append(duration);

            const marker = makeElement("button", "timeline-marker");
            marker.type = "button";
            marker.style.left = "0";
            marker.setAttribute("aria-label", `${event.title}, ${formatDate(event.startDate)} to ${event.end === null ? "Present" : formatDate(event.endDate)}`);
            marker.setAttribute("aria-controls", "timeline-detail-panel");
            marker.setAttribute("aria-expanded", "false");
            marker.title = event.title;
            marker.addEventListener("pointerenter", () => showDetail(event, marker));
            marker.addEventListener("pointerleave", () => {
                if (activeMarker === marker && !isPinned && document.activeElement !== marker) closeDetail();
            });
            marker.addEventListener("focus", () => showDetail(event, marker));
            marker.addEventListener("blur", () => {
                if (activeMarker === marker && !isPinned && !marker.matches(":hover")) closeDetail();
            });
            marker.addEventListener("click", () => {
                if (activeMarker === marker && isPinned) {
                    closeDetail();
                } else {
                    showDetail(event, marker);
                    isPinned = true;
                }
            });

            eventBar.append(marker);
            lane.append(eventBar);
        });

        const noteEvents = [
            ...news.map(item => ({
                title: "News",
                startDate: item.date,
                endDate: item.date,
                end: item.date.toISOString().slice(0, 10),
                info: item.info
            })),
            ...awards.map(item => {
                const date = parseDate(item.date, "award date");
                return {
                    title: "Award: " + item.award,
                    startDate: date,
                    endDate: date,
                    end: item.date,
                    info: item.group,
                    isAward: true
                };
            })
        ].sort((a, b) => a.startDate - b.startDate);

        const notesByDate = new Map();
        noteEvents.forEach(note => {
            const dateKey = `${note.startDate.getFullYear()}-${note.startDate.getMonth()}-${note.startDate.getDate()}`;
            const dateNotes = notesByDate.get(dateKey) || [];
            dateNotes.push(note);
            notesByDate.set(dateKey, dateNotes);
        });

        noteEvents.forEach(note => {
            const marker = makeElement("button", `timeline-note-marker${note.isAward ? " is-award" : ""}`);
            marker.type = "button";
            const dateKey = `${note.startDate.getFullYear()}-${note.startDate.getMonth()}-${note.startDate.getDate()}`;
            const dateNotes = notesByDate.get(dateKey);
            const noteIndex = dateNotes.indexOf(note);
            const offset = (noteIndex - (dateNotes.length - 1) / 2) * 8;
            marker.style.left = `calc(${xPosition(note.startDate)}px + ${offset}px)`;
            marker.setAttribute("aria-label", `${note.title}, ${formatDate(note.startDate)}`);
            marker.setAttribute("aria-controls", "timeline-detail-panel");
            marker.setAttribute("aria-expanded", "false");
            marker.title = `${note.title} (${formatDate(note.startDate)})`;
            marker.addEventListener("pointerenter", () => showDetail(note, marker));
            marker.addEventListener("pointerleave", () => {
                if (activeMarker === marker && !isPinned && document.activeElement !== marker) closeDetail();
            });
            marker.addEventListener("focus", () => showDetail(note, marker));
            marker.addEventListener("blur", () => {
                if (activeMarker === marker && !isPinned && !marker.matches(":hover")) closeDetail();
            });
            marker.addEventListener("click", () => {
                if (activeMarker === marker && isPinned) {
                    closeDetail();
                } else {
                    showDetail(note, marker);
                    isPinned = true;
                }
            });
            notesLane.append(marker);
        });

        grid.querySelectorAll(".timeline-gridline").forEach(gridline => {
            gridline.style.height = `${lanes.scrollHeight}px`;
        });

        scroll.addEventListener("keydown", event => {
            if (event.key === "Escape") closeDetail();
        });
        ["wheel", "touchstart", "touchmove", "pointerdown", "keydown"].forEach(type => {
            scroll.addEventListener(type, () => {
                if (!reduceMotion) idleResumeAt = performance.now() + 1800;
            }, { passive: true });
        });
        scroll.addEventListener("scroll", repositionDetail, { passive: true });
        window.addEventListener("resize", repositionDetail);
        window.addEventListener("scroll", repositionDetail, true);

        const latestEvent = parsedEvents[parsedEvents.length - 1];
        const latestCenter = (xPosition(latestEvent.startDate) + xPosition(latestEvent.endDate)) / 2;
        const targetScroll = Math.max(0, Math.min(
            latestCenter - scroll.clientWidth / 2,
            scroll.scrollWidth - scroll.clientWidth
        ));
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.setTimeout(() => {
            scroll.scrollTo({ left: targetScroll, behavior: reduceMotion ? "auto" : "smooth" });
            if (!reduceMotion) {
                idleResumeAt = performance.now() + 1200;
                window.setTimeout(startIdleScroll, 1000);
            }
        }, 100);
    }

    Promise.all([
        fetchResource("pages/experience-timeline.html", "text"),
        fetchResource("pages/experience-timeline.json", "json"),
        fetchResource("news/news.txt", "text")
    ]).then(([markup, timelineData, newsText]) => {
        mount.innerHTML = markup;
        const events = Array.isArray(timelineData) ? timelineData : timelineData.events;
        const awards = Array.isArray(timelineData) ? [] : (Array.isArray(timelineData.awards) ? timelineData.awards : []);
        renderTimeline(events, awards, parseNews(""));
    }).catch(showError);
})();
