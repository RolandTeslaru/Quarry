# Palantir Foundry Vertex — illustrated feature guide

Vertex puts a network of real objects on a canvas. An analyst can start with one airport, trace the flights that connect it to another, highlight delays at a particular time, then turn the investigation into a template for other airports. The same tools can show how equipment, sensor readings and maintenance events relate in a production line.

![A system graph with operating values on the canvas and historical measurements below](https://www.palantir.com/docs/resources/foundry/vertex/vertex_overview-system_graph.jpg)

**Scope.** This guide covers the 30 pages in Palantir’s public [Vertex documentation](https://www.palantir.com/docs/foundry/vertex/overview) and its [example workflows](https://www.palantir.com/docs/foundry/vertex/example-use-cases). Screenshots and recordings come from Palantir’s examples across releases. They illustrate documented behavior. No live customer deployment was tested. Permissions, Ontology configuration and enrollment settings affect the available controls.

| What do you want to do? | Where to start |
| --- | --- |
| Inspect an object or narrow a selection | [Canvas and selection](#canvas-and-selection) |
| Discover neighbors or explain a connection | [Relationship search](#relationship-search) |
| Build and rerun a filtered traversal | [Saved searches](#saved-searches) |
| Organize a dense graph | [Layouts and grouping](#layouts-and-grouping) |
| Encode metrics and keep named views | [Layers and visual rules](#layers-and-visual-rules) |
| Replay an incident or compare readings | [Time and events](#time-and-events) |
| Explain a process or mark up an image | [Diagrams and media](#diagrams-and-media) |
| Test a proposed change | [Scenarios](#scenarios) |
| Save work, share it or recover a version | [Graph history and access](#graph-history-and-access) |
| Repeat an investigation with different inputs | [Templates and launch links](#templates-and-launch-links) |
| Connect a graph to an app or ship a template | [Workshop and Marketplace](#workshop-and-marketplace) |
| Understand missing controls or partial results | [Administration and limits](#administration-and-limits) |

## Canvas and selection

Open a published graph or choose **New Graph → Add objects**. Search for starting objects and add them to the blank canvas. Selecting a node opens its properties on the left. A group can represent many objects, and even an edge can carry an inspectable object.

![Blank graph and object picker entry point](https://www.palantir.com/docs/resources/foundry/vertex/explore_objects_1.jpg)

![Selecting San Francisco International Airport reveals its properties](https://www.palantir.com/docs/resources/foundry/vertex/explore_objects_2.jpg)

**Add context.** Use the plus control in Selection to add a derived value, such as a count of alerts on connected routes. A published Function can compute values for a whole set in one call. The same result can drive a label or color rule. Compatible additional inputs can use constants or graph parameters. [Derived properties](https://www.palantir.com/docs/foundry/vertex/derive-property-functions)

![Derived metric above the stored airport properties and the function picker below](https://www.palantir.com/docs/resources/foundry/vertex/explore_objects_3.jpg)

**Move through loaded objects.** Press `L` to replace the selection with its neighbors or `Shift+L` to keep the current objects and include neighbors. The Selection menu can follow a specific link or restrict neighbors by type. Press `?` for shortcuts. Where available, `Cmd/Ctrl+K` opens the operation palette.

**Narrow the selection.** The histogram counts values for properties of the selected objects. Pick values to see matching objects selected on the graph. For example, select the flights around an airport, then choose the carriers of interest. This step works on the objects already present.

![Two property values selected in the histogram with matching flights on the canvas](https://www.palantir.com/docs/resources/foundry/vertex/explore_objects_14.jpg)

**Filter a published view.** In read-only exploration, use **Filter to** to retain matches or **Filter out** to exclude them. Applied filters appear above the canvas. Remove one with its × or clear them together. [Exploring existing graphs](https://www.palantir.com/docs/foundry/vertex/graphs-explore)

![Applied filters above the graph after a histogram selection](https://www.palantir.com/docs/resources/foundry/vertex/explore-existing-5.jpg)

## Relationship search

Right-click a node or group and choose **Search Around**. Counts beside the relationships help estimate how much the graph will grow. Choose a relation to add results immediately, or **Open** beside the count to filter before adding them. [Object relationships and shortcuts](https://www.palantir.com/docs/foundry/vertex/explore-object-relationships)

![Two selected airports and the available relationship searches](https://www.palantir.com/docs/resources/foundry/vertex/explore_objects_search_around_menu.png)

| Operation | Effect |
| --- | --- |
| Select linked objects | Changes the selection within the loaded graph. |
| Search by relation | Retrieves neighbors through a defined Ontology link. |
| All linked objects | Adds every linked neighbor, also available with `Cmd/Ctrl+Shift+S`. |
| Links to objects on graph | Discovers connections to objects already displayed. Use `Cmd+Option+S` or `Ctrl+Alt+S`. |
| Shortest path | Requires exactly two selected objects. Returns the first shortest connection found. |
| Saved Search Around | Replays a traversal defined in the visual builder. |
| Search Around Function | Runs published logic that returns a graph, including relationships computed specifically for this investigation. |

**Inspect the relationship itself.** If a manifest backs an Aircraft–Flight link, the aircraft’s menu offers flights. After expansion, select the edge to inspect the manifest. Starting from the manifest exposes both endpoints.

**Custom searches.** The toolbar and context menu expose compatible Functions. A Function accepts one object or a list and returns a graph. Vertex generates a form for additional scalar arguments such as dates or numbers. This lets a team distribute a domain-specific search without asking each analyst to reconstruct it. [Graph generation with Functions](https://www.palantir.com/docs/foundry/vertex/generate-graph-functions)

![Function-backed searches in the graph menu](https://www.palantir.com/docs/resources/foundry/vertex/graph_generation_and_search_around-ui.jpg)

## Saved searches

### Build a route in V2

Suppose you want itineraries from SFO to JFK with short flight legs. **Shortest path** alone cannot express the dates, duration and direction of every leg. The [V2 builder](https://www.palantir.com/docs/foundry/vertex/saved-search-around-v2) lets you specify those constraints before loading results.

1. Select the starting objects and open the search panel. Set the end condition. V2 accepts mixed starting types.
2. Add steps with one or several object types, or use **Any Object Type**. Choose allowed links and their directions.
3. Filter object properties at each step. For object-backed links, filter the relationship’s own properties too. Use **intersection objects** to restrict a step to specific known objects, such as JFK.
4. Repeat a single step or a section. A skip connection provides a shorter alternative. For the flight example, repeat the airport and flight sequence, exclude returns to SFO and restrict each leg to 150 minutes within the chosen departure dates.

![Connecting-flight search with constraints and a repeated section](https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_example.png)

![Intersection limiting an intermediate step to five particular runways](https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_intersection_objects.png)

### Inspect the plan and run it

**Stage Query** lists concrete routes through the Ontology schema. Choose which paths to run and supply parameter values. During execution, Vertex follows links forward, works backward to discard branches that miss the destination, then draws surviving connections. A late filter can therefore remove early candidates.

![Animation of forward traversal followed by pruning and connection of surviving paths](https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_how_it_works.gif)

Results arrive path by path. Pause manually or after a match, inspect the graph, then resume. Restart a completed run or return to editing. Check individual path failures and limit warnings before concluding two objects have no connection.

![Paused execution with statuses for alternative flight paths](https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_example_paused.png)

![The surviving routes after grouping and layout](https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_results.png)

### Reuse and migrate

Give parameters names, descriptions and defaults. Bind one parameter to matching filter fields to change them together. Save the search as its own resource. Load it in another graph, select compatible starting objects or attach it to a template.

![Binding a filter to a reusable parameter](https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_parameter_filter.png)

[The V1 panel](https://www.palantir.com/docs/foundry/vertex/saved-search-around-v1) starts with one type, chains links, reports counts and allows filters and parameters. You can add intermediate results or keep traversing. V2 replaces that panel where enabled. **Any Object Type** identifies the newer builder. When opening a V1 resource in V2, review dropped filters and reversed range bounds before resaving. V1 swapped reversed bounds automatically. V2 can return zero matches.

![Earlier builder with chained relationship steps](https://www.palantir.com/docs/resources/foundry/vertex/explore_objects_7.png)

## Layouts and grouping

[Layout controls](https://www.palantir.com/docs/foundry/vertex/graphs-display-options) reposition objects. Grouping changes how many visible elements represent them. An analyst can cluster flights by carrier to see patterns, then collapse each carrier into one node to reduce clutter.

![Layout menu with settings beside configurable algorithms](https://www.palantir.com/docs/resources/foundry/vertex/styling_layout_1.png)

| Layout | Useful controls |
| --- | --- |
| Auto or circular | Quickly redistribute nodes without extra settings. |
| Hierarchy | Choose horizontal or vertical flow, reverse it or nominate a root. |
| Grid | Constrain rows or columns and stagger alternate rows. |
| Row or column | Order by a property and reverse the sort. |
| Radial | Pick a center and adjust spacing. |
| Cluster | Separate by type or an eligible categorical property. |
| Cartesian | Map numeric properties to either axis, reverse axes and choose scaling where supported. |

**Collapse nodes.** Group selected objects by type or use histogram values to group by property. Inspect membership in Selection. Ungroup the whole node or extract only the objects selected through the panel or histogram.

![Grouping a selection from property values in the histogram](https://www.palantir.com/docs/resources/foundry/vertex/styling_group_by_property.jpg)

**Represent transactions as edges.** Collapse flights between two airports into their connection. The edge can now carry a count or another metric. Ungroup it to inspect individual flights. Ontology administrators can configure [link merging](https://www.palantir.com/docs/foundry/vertex/link-merging) so a **Link via** search produces this representation automatically.

![Transaction objects grouped into the edge between endpoints](https://www.palantir.com/docs/resources/foundry/vertex/styling_group_edge.jpg)

## Layers and visual rules

**Quick edits** act on compatible selections. The floating toolbar can launch configured Actions, add neighbors, remove nodes, open layer styling or drag objects into another compatible app such as Insight. Multi-selection exposes shared formatting controls. Editing a shared template affects other instances too.

**Layer rules** can affect unselected objects. Start with the type’s default layer. Where multiple layers are enabled, give a subset an inherited style, adjust membership, lock it, make it the default, merge it into the parent or delete it. [Styling, layers and selections](https://www.palantir.com/docs/foundry/vertex/graphs-display-options)

![Object styling controls beside the graph](https://www.palantir.com/docs/resources/foundry/vertex/styling_object_styling_panel.jpg)

- **Nodes** can appear as compact symbols or full cards. Set fill, subtitles, event counts and extended labels. Drive color from properties, computed values or a time-dependent measure. Show measured and simulated readings together.
- **Edges** support straight, curved and orthogonal routes. Control arrow direction and visibility. Map color or width to a property, label grouped objects with aggregates and add event badges. For example, a thick line can mean heavy traffic while a red badge signals disruption.

![Extended labels place metrics beside the objects they describe](https://www.palantir.com/docs/resources/foundry/vertex/styling_extended_labels_1.jpg)

![Variable line width communicates differences in volume](https://www.palantir.com/docs/resources/foundry/vertex/styling_width.png)

**Save a style** to switch between different encodings of the same network, such as carrier performance and satisfaction.

![Saved styles for one graph](https://www.palantir.com/docs/resources/foundry/vertex/styling_saved_styles.jpg)

**Save a selection** to recall specific objects represented by nodes or edges. Name and color the set, then use Layers to reselect, rename, recolor, hide its borders, edit membership or delete it. Membership may overlap. The border shows up to three selection colors.

![Split borders identify objects belonging to several saved selections](https://www.palantir.com/docs/resources/foundry/vertex/saved-selection-layers-panel-and-borders.png)

## Time and events

Three controls answer different questions. The **cursor** chooses the instant used for readings. The **window** sets the interval on display. A **time filter** fades objects outside a chosen interval. [Temporal data in Vertex](https://www.palantir.com/docs/foundry/vertex/events-overview)

### Compare moments

Drag the cursor or enter dates in the top [time selector](https://www.palantir.com/docs/foundry/vertex/use-time-selection). Add comparison windows with **Compare**. Labels and free-standing readouts update so you can compare operating conditions, including modeled values from a case study.

![Comparing two time selections on one graph](https://www.palantir.com/docs/resources/foundry/vertex/changes-over-time-2.jpg)

### Investigate an incident

An event is an object with a duration. For example, a delay badge can appear on a flight only while the delay is active. Inspect the flight’s Events tab, use Search Around to bring the delay itself onto the graph, or choose **Open linked events** to review several incidents in the series panel. [Related events](https://www.palantir.com/docs/foundry/vertex/explore-related-events)

![A delay selected as its own object with full details in the sidebar](https://www.palantir.com/docs/resources/foundry/vertex/explore-events-4.jpg)

![Linked incidents in the lower panel](https://www.palantir.com/docs/resources/foundry/vertex/explore-events-5.jpg)

In Ontology Manager, [event configuration](https://www.palantir.com/docs/foundry/vertex/configure-events) maps start and end timestamps, with optional description and linked object. Both time properties must be designated. An empty end value on a particular event leaves it open-ended. Color and severity distinguish incidents. Older configurations can use legacy type classes.

### Inspect measurements

An object’s **Series** tab lists related measurements where time series are available. Open a trace below the graph, move through its history, attach its value to a node or place a separate readout on the canvas. Open the series in Quiver or Object Explorer for deeper investigation. [Time series controls](https://www.palantir.com/docs/foundry/vertex/explore-time-series)

![Time series plotted beneath the connected objects](https://www.palantir.com/docs/resources/foundry/vertex/changes-over-time-4.jpg)

Expand the legend to recolor or hide one trace or hide a group. Where enabled, center the graph on the related object. Removing a trace leaves the source intact. Preview axes have their own toggle. Configured [measure thresholds](https://www.palantir.com/docs/foundry/vertex/configure-thresholds) can flag breaches.

![Placing a measured value on the graph as a readout](https://www.palantir.com/docs/resources/foundry/vertex/changes-over-time-5.jpg)

### Configure and replay a timeline

1. Open **Layers** and assign a timeline shape. A diamond needs one timestamp. A bar needs a start and end. Choose fixed colors or map them to a property or measure.
2. Open **Timeline**, use **Zoom to fit**, then expand to separate object types into rows. An empty timeline often means no populated time property has been assigned.
3. Double-click, drag or type a precise cursor time. Shift-drag to filter a range. Add related series alongside the events.
4. Play at a preset speed. Playback loops inside the active filter or the displayed window. [Timeline controls](https://www.palantir.com/docs/foundry/vertex/timeline)

![Expanded timeline below the graph](https://www.palantir.com/docs/resources/foundry/vertex/timeline_overview-expanded.png)

![Playback constrained to a time filter](https://www.palantir.com/docs/resources/foundry/vertex/timeline_playback_with_filter.png)

## Diagrams and media

### Draw a process · Beta

In an editable graph, use **Create** to place headings, text, shapes, regions, notes, freehand marks (`P`) or connectors (`E`). Format several compatible items together. Adjust fill, opacity, borders, typography, line patterns and arrows. Save the graph to retain the drawing. Available tools vary by enrollment. [Diagram editor](https://www.palantir.com/docs/foundry/vertex/diagrams)

![Create menu over an editable process graph](https://www.palantir.com/docs/resources/foundry/vertex/vertex-diagram-access-create-menu.png)

A manually drawn arrow explains the process within the graph. It creates no Ontology link. A configured Action attached to an edge tool can write data when submitted. This distinction matters when a diagram mixes explanations with operational records.

![Production process diagram with live values alongside the steps](https://www.palantir.com/docs/resources/foundry/vertex/vertex_use_cases-production_diagram.jpg)

### Annotate an image

[Media layers](https://www.palantir.com/docs/foundry/vertex/media-layers) anchor objects to locations on an image. Palantir’s example uses a deck plan and linked room records. The image object needs a media reference. Annotation objects carry pixel coordinates and link back to the image. Creating or modifying records requires matching Actions.

![Colored room objects over a deck plan](https://www.palantir.com/docs/resources/foundry/vertex/media-layers-style-result.png)

1. Search for the image object, filter the results and add it as a media layer. Search Around to load linked annotations. If needed, choose the property holding bounding-box coordinates.
2. Select a region to inspect its object. Style the annotation layer’s fill and outline to distinguish categories.
3. Right-click the image, choose **Create Annotation** and draw the region. Pick a configured Action and complete its form. The drawing supplies coordinates.
4. Move or resize an existing region and submit the edit Action to persist the new bounds.

![Drawing a bounding box on the image](https://www.palantir.com/docs/resources/foundry/vertex/media-layers-draw-annotation.png)

![Creating the linked annotation from the selected region](https://www.palantir.com/docs/resources/foundry/vertex/media-layers-action-form.png)

![Updating coordinates after moving an existing annotation](https://www.palantir.com/docs/resources/foundry/vertex/media-layers-linen-locker-edit.png)

## Scenarios

**What would change if we took this action?** Create a scenario, add a configured Action, supply its inputs and submit it into the scenario. Combine several proposed changes, run the scenario and inspect the effects. Scenario edits stay isolated from the base Ontology. For new model integrations Palantir recommends exposing the model through a Function and calling it from an Action. [Scenarios](https://www.palantir.com/docs/foundry/vertex/scenarios-overview) · [Running a case study](https://www.palantir.com/docs/foundry/vertex/scenarios-getting-started)

![Adding a proposed Action to a scenario](https://www.palantir.com/docs/resources/foundry/vertex/simulate-system-12.jpg)

![Configuring the proposed change](https://www.palantir.com/docs/resources/foundry/vertex/simulate-system-13.jpg)

**Legacy model workflow · Sunset.** Palantir still documents direct model selection, configuration, execution and chaining. The sunset applies to these workflows. Ontology scenarios and function-backed Actions remain supported.

- Select a published or recommended model and its configuration version. Set a time window with known readings, optionally smooth series and restrict scope to objects on the graph.
- Choose properties, series and measures as inputs or outputs. Run an unchanged baseline, override an input and rerun. Compare output columns and node readouts. Rename runs and case studies to preserve the alternatives.
- Enable an automatic baseline for runs with overrides or Actions. In a chain, an upstream output supplies a mapped downstream input. A link icon identifies that dependency. [Legacy options](https://www.palantir.com/docs/foundry/vertex/scenarios-options) · [Chained models](https://www.palantir.com/docs/foundry/vertex/chained-models)

![Input overrides and modeled results in the legacy scenario table](https://www.palantir.com/docs/resources/foundry/vertex/simulate-system-10.jpg)

## Graph history and access

Use **Save as** to name the draft and select a project. **Save** updates that graph. **Duplicate** starts an independent investigation. Share a link with a chosen role and review who has used it under Roles. [Saving and collaboration](https://www.palantir.com/docs/foundry/vertex/save-share)

![Project location and sharing controls](https://www.palantir.com/docs/resources/foundry/vertex/save_share_collaborate-draft.jpg)

**Access follows the underlying data.** A recipient may see the shape of the network even when permissions or deleted records leave object details or time series unavailable. Sharing the graph grants no extra access to those resources.

**Enable versioning** to record subsequent saves. Graph History opens old versions read-only. Reverting creates a new version containing the earlier state, preserving the intervening history.

![Graph History with an earlier revision available for inspection](https://www.palantir.com/docs/resources/foundry/vertex/graph_history.png)

[Read-only mode](https://www.palantir.com/docs/foundry/vertex/read-only-mode) hides the editing toolbar and prevents adding or rearranging objects, including expansion through Search Around. It applies in Carbon, Notepad embeds and Workshop widgets configured for viewing. Inspecting properties and filtering remain useful in this mode.

## Templates and launch links

| Resource | What it preserves | When to use it |
| --- | --- | --- |
| Graph | A particular investigation and its presentation | Resume or share this case. |
| Saved selection | Named membership within the graph | Return to the same objects. |
| Saved style | A visual treatment | Switch which metrics stand out. |
| Saved Search Around | Traversal steps, filters and parameters | Run the same question from different objects. |
| Graph template | Inputs, searches, styling, layout and graph settings | Generate a consistent starting view for each new case. |

### Turn an investigation into a template

Choose **Save as Template**. Define object inputs, optional interface-based inputs where enabled, and scalar values such as a date. Attach relations, saved searches or Functions to object parameters. Bind additional inputs to constants or parameters. Include the layers to retain, select a layout and review the summary. [Template authoring](https://www.palantir.com/docs/foundry/vertex/graphs-template)

![Defining inputs for a reusable graph](https://www.palantir.com/docs/resources/foundry/vertex/template-configure-parameters.png)

![Attaching searches to the template inputs](https://www.palantir.com/docs/resources/foundry/vertex/template-configure-search-arounds.png)

Supply new values when opening the template. The Parameters control can select the supplied objects or regenerate the graph. Where available, the dedicated editor previews changes with sample values. Saving a generated exploration leaves the template unchanged.

![Recording of a template being reused with new inputs](https://www.palantir.com/docs/resources/foundry/vertex/template-usage.gif)

### Launch from another app

A link from Object Explorer or another app can open a graph already focused on the relevant investigation. [URL parameters](https://www.palantir.com/docs/foundry/vertex/generate-graph-apps)

- On `/workspace/vertex/graph/create`, pass `objectRid` or `objectSetRid` to seed nodes. Add `searchAroundFnRid` to run a Function on those inputs. Use `selectObjectRid` to center an object already present.
- New and existing graph links support `selectedTime`, `startTime` and `endTime` in ISO form or Unix milliseconds. Existing graphs use `/workspace/vertex/graph/{graphRid}`.
- Template links can preload an object or set using `objectRid` or `objectSetRid`.

![Object Explorer hyperlink configuration for opening Vertex](https://www.palantir.com/docs/resources/foundry/vertex/generate_graph_from_other_app-ui.jpg)

## Workshop and Marketplace

### Embed an investigation

Add the **Vertex Graph** widget and select a graph, diagram or template. An editable embed lets users explore without changing its source template. The [Workshop configuration](https://www.palantir.com/docs/foundry/vertex/embed-graph-workshop) controls what flows between the graph and the rest of the module.

![Vertex in the Workshop widget picker](https://www.palantir.com/docs/resources/foundry/vertex/workshop-adding-widget.png)

| Controls | What the app builder can connect |
| --- | --- |
| Input | Pick a fixed resource or pass a resource RID through a variable. Bind template inputs, choose a subgraph by object, append on changes or regenerate. A refresh key forces a reload. |
| Scenario | Load an isolated scenario and optionally regenerate when it changes. |
| Interaction | Publish selected objects or the entire active subgraph to other widgets. Add objects, zoom to a set, open a drawer on selection or react to successful Actions. Allow all, selected or no Actions. |
| Time | Synchronize the cursor and window with date or timestamp variables. |
| Capabilities | Set read-only mode, open the current state in full Vertex, allow saving or enable PNG export for users with export permission. |
| Interface | Choose panels for layers, selection, search, histogram, graph information, history, series and time. Configure initial expansion, subgraph navigation, Add object and missing-input messaging. |

![Workshop interaction settings for selected objects and events](https://www.palantir.com/docs/resources/foundry/vertex/workshop-interaction-section.png)

![Widget capabilities and saving controls](https://www.palantir.com/docs/resources/foundry/vertex/workshop-capabilities-section.png)

**Resume an investigation from a record.** Start with a template. Configure the save name, folder, dialog and versioning. On creation, trigger an event or run an Action that writes the new graph RID into a resource-reference property. Bind that property to **Override graph RID** so the next visit opens the saved investigation.

### Distribute a template

Use Foundry DevOps to add the template from Compass as a [Marketplace product output](https://www.palantir.com/docs/foundry/vertex/marketplace-vertex). V2 saved searches can travel with it. Migrate V1 searches first and check the migration warnings. Searches containing intersection objects cannot be packaged. Replace a fixed intersection with an equivalent filter if the workflow allows it.

![Migration warning to review before saving an older search in V2](https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_migration_warning.png)

## Administration and limits

A Vertex Admin sets [organization defaults in Control Panel](https://www.palantir.com/docs/foundry/vertex/vertex-settings-control-panel). These cover the initial time span, graph or beta diagram mode, icon categories, live polling and stale-reading warnings. Administrators also control object picker limits, maximum search results, when large results collapse into groups, template nesting depth and legacy model mappings.

![Vertex settings in Control Panel](https://www.palantir.com/docs/resources/foundry/vertex/control-panel-vertex.png)

**A small graph can have several explanations.** A grouped node can contain many objects. A time filter can fade nodes. A search can return partial results. Inspect group membership, active filters and path warnings separately.

| V2 default | Consequence |
| --- | --- |
| 100 steps or 100 loops | Exceeding either prevents planning. |
| 50 hops or 10,000 explored types | Planning can stop with only the paths discovered so far. |
| 500 paths per starting type | The planner keeps the shortest paths up to this limit. |
| 50,000 results, 50,000 objects whose links are read, or one million links per step per path | A step may be truncated. The combined graph can exceed these per-step counts. |

These [search limits](https://www.palantir.com/docs/foundry/vertex/saved-search-around-v2) vary by enrollment. Narrow the starting set, apply filters, shorten loops or deselect expensive paths. Check the warning again before interpreting an empty or incomplete result.

![Planning warning when the number of possible paths exceeds the limit](https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_query_plan_warning.png)
