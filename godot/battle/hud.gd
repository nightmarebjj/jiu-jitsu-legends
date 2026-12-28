extends Control
# Scoreboard, move buttons, stick and contest meter, drawn in Godot. One input path for mouse and multi-touch.

signal pressed(action: String)

const INK := Color(0.03, 0.036, 0.055, 0.86)
const LINE := Color(1, 1, 1, 0.13)
const TEXT := Color(0.96, 0.96, 0.94)
const DIM := Color(0.7, 0.74, 0.82)
const GOLD := Color(1.0, 0.75, 0.28)
const RED := Color(0.93, 0.27, 0.2)
const BLUE := Color(0.3, 0.56, 1.0)

var state := {}
var font: FontFile
var unit := 1.0
var dpr := 1.0
var view := Vector2.ZERO
var portrait := false
var regions := []
var stick := Vector2.ZERO
var stick_touch := -99
var stick_center := Vector2.ZERO
var message := ""
var message_age := 9.0
var tap_age := 9.0

func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	font = FontFile.new()
	font.data = FileAccess.get_file_as_bytes("res://font.ttf")

func show_message(text: String) -> void:
	message = text
	message_age = 0.0

func _process(delta: float) -> void:
	message_age += delta
	tap_age += delta
	var pixels := get_viewport_rect().size
	portrait = pixels.y > pixels.x
	unit = pixels.x / 430.0 if portrait else maxf(pixels.y / 720.0, 0.7 * dpr)
	view = pixels / unit
	stick_center = Vector2(86, view.y - 216) if portrait else Vector2(120, view.y - 120)
	queue_redraw()

func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		if event.pressed:
			_press(event.position / unit, event.index)
		elif event.index == stick_touch:
			_release()
	elif event is InputEventScreenDrag and event.index == stick_touch:
		_drag(event.position / unit)
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			_press(event.position / unit, -1)
		elif stick_touch == -1:
			_release()
	elif event is InputEventMouseMotion and stick_touch == -1:
		_drag(event.position / unit)

func _press(at: Vector2, index: int) -> void:
	for region in regions:
		var rect: Rect2 = region[0]
		if rect.has_point(at):
			var action: String = region[1]
			if action == "tap":
				tap_age = 0.0
			pressed.emit(action)
			return
	if state.get("phase", "") == "fight" and state.get("contest") == null and at.distance_to(stick_center) < 105:
		stick_touch = index
		_drag(at)

func _drag(at: Vector2) -> void:
	stick = ((at - stick_center) / 52.0).limit_length(1.0)

func _release() -> void:
	stick_touch = -99
	stick = Vector2.ZERO

func _draw() -> void:
	regions = []
	if state.is_empty():
		return
	draw_set_transform(Vector2.ZERO, 0.0, Vector2(unit, unit))
	var phase: String = state.phase
	if phase == "menu":
		_menu()
		return
	_scoreboard()
	if phase == "countdown":
		var count := str(maxi(1, ceili(3.0 - float(state.time))))
		_text(count, Vector2(view.x / 2, view.y * 0.47), 150, TEXT, 0)
		_text("GET READY", Vector2(view.x / 2, view.y * 0.47 + 42), 30, GOLD, 0)
	elif phase == "over":
		_result()
	elif state.contest != null:
		_contest()
	else:
		_controls()
	if message_age < 1.6 and phase == "fight":
		var fade := clampf((1.6 - message_age) * 3.0, 0.0, 1.0)
		var size := 27 if portrait else 38
		_text(message, Vector2(view.x / 2, view.y * 0.27 - message_age * 8.0), size, Color(TEXT, fade), 0)

func _scoreboard() -> void:
	var width := minf(view.x - 24.0, 980.0)
	var left := (view.x - width) / 2.0
	var clock := 88.0 if portrait else 128.0
	var side := (width - clock) / 2.0
	for i in 2:
		var p: Dictionary = state.players[i]
		var color := RED if i == 0 else BLUE
		var x := left if i == 0 else left + side + clock
		_panel(Rect2(x, 14, side, 66), INK, LINE)
		draw_rect(Rect2(x if i == 0 else x + side - 5, 14, 5, 66), color)
		var name_size := 17 if portrait else 24
		var score_x := x + side - 14 if i == 0 else x + 14
		var name_x := x + 16 if i == 0 else x + side - 16
		_text(str(p.name).to_upper(), Vector2(name_x, 42), name_size, TEXT, -1 if i == 0 else 1)
		_text(str(int(p.points)), Vector2(score_x, 48), 36, GOLD, 1 if i == 0 else -1)
		var bar := Rect2(x + 14, 60, side - 28, 9)
		draw_rect(bar, Color(1, 1, 1, 0.12))
		var ratio := clampf(float(p.energy) / float(p.max), 0.0, 1.0)
		var fill := bar.size.x * ratio
		draw_rect(Rect2(bar.position.x if i == 0 else bar.end.x - fill, 60, fill, 9), color)
	var middle := Rect2(left + side, 14, clock, 66)
	draw_rect(middle, Color(0.015, 0.018, 0.03, 0.95))
	var seconds := ceili(float(state.remaining))
	_text("%d:%02d" % [seconds / 60, seconds % 60], Vector2(view.x / 2, 56), 32 if portrait else 42, RED if seconds <= 10 else TEXT, 0)
	var place: String = state.position
	if place != "standing":
		place = ("TOP · " if state.top == state.players[0].id else "BOTTOM · ") + place
	var label_width := font.get_string_size(place.to_upper(), HORIZONTAL_ALIGNMENT_LEFT, -1, 18).x + 28.0
	_panel(Rect2((view.x - label_width) / 2.0, 86, label_width, 28), INK, LINE)
	_text(place.to_upper(), Vector2(view.x / 2, 106), 18, TEXT, 0)

func _controls() -> void:
	draw_circle(stick_center, 62, Color(0.03, 0.036, 0.055, 0.6))
	draw_arc(stick_center, 62, 0, TAU, 48, Color(1, 1, 1, 0.25), 2.0, true)
	draw_circle(stick_center + stick * 36.0, 27, Color(1, 1, 1, 0.8 if stick_touch != -99 else 0.45))
	var gap := 7.0
	var columns := 5
	var size := Vector2((view.x - 24 - gap * 4) / 5.0, 62) if portrait else Vector2(minf(146.0, (view.x - 270 - gap * 4) / 5.0), 62)
	var start := Vector2(view.x - 12 - size.x * 5 - gap * 4, view.y - 14 - size.y * 2 - gap)
	var moves: Array = state.moves
	for i in moves.size():
		var move: Dictionary = moves[i]
		var ready: bool = move.ok
		var rect := Rect2(start + Vector2((i % columns) * (size.x + gap), int(i / columns) * (size.y + gap)), size)
		_panel(rect, Color(0.62, 0.4, 0.08, 0.92) if ready else INK, GOLD if ready else LINE)
		var words := str(move.name).to_upper()
		var font_size := 19
		while font_size > 10 and font.get_string_size(words, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x > size.x - 10:
			font_size -= 1
		_text(words, rect.position + Vector2(size.x / 2, 32), font_size, TEXT if ready else Color(DIM, 0.55), 0)
		_text(("KEY %d" % ((i + 1) % 10)) if not portrait else "%d EN" % int(move.cost), rect.position + Vector2(size.x / 2, 51), 13, Color(TEXT, 0.8) if ready else Color(DIM, 0.45), 0)
		if ready:
			regions.append([rect, "move:%d" % i])

func _contest() -> void:
	var c: Dictionary = state.contest
	var width := minf(view.x - 24, 620)
	var box := Rect2((view.x - width) / 2, view.y - 234, width, 220)
	_panel(box, Color(0.03, 0.036, 0.055, 0.92), GOLD if c.mine else RED)
	var title: String = ("FINISH THE " if c.mine else "DEFEND THE ") + str(c.move).to_upper()
	_text(title, box.position + Vector2(20, 36), 23 if portrait else 28, TEXT, -1)
	_text("%.1f" % maxf(0.0, float(c.left)), box.position + Vector2(width - 20, 36), 28, GOLD, 1)
	var bar := Rect2(box.position + Vector2(20, 52), Vector2(width - 40, 20))
	var total := maxf(1.0, float(c.my_taps) + float(c.their_taps))
	var share := clampf((float(c.my_taps) + 0.5) / (total + 1.0), 0.04, 0.96)
	draw_rect(bar, BLUE)
	draw_rect(Rect2(bar.position, Vector2(bar.size.x * share, 20)), RED)
	draw_rect(Rect2(bar.position + Vector2(bar.size.x * share - 2, -4), Vector2(4, 28)), Color.WHITE)
	_text(str(int(c.my_taps)), box.position + Vector2(20, 94), 19, TEXT, -1)
	_text(str(int(c.their_taps)), box.position + Vector2(width - 20, 94), 19, TEXT, 1)
	_text("TECHNIQUE %d%%" % roundi(float(c.quality) * 100), box.position + Vector2(width / 2, 94), 16, DIM, 0)
	var pad := Rect2(box.position + Vector2(20, 106), Vector2(width - 40, 100))
	if tap_age < 0.08:
		pad = pad.grow(-4)
	_panel(pad, RED if tap_age > 0.08 else RED.lightened(0.25), Color(1, 1, 1, 0.4))
	_text("TAP FAST", pad.position + Vector2(pad.size.x / 2, 53), 42, TEXT, 0)
	_text("OR PRESS SPACE", pad.position + Vector2(pad.size.x / 2, 81), 17, Color(TEXT, 0.85), 0)
	# The whole lower screen counts, so fast tapping never misses.
	regions.append([Rect2(0, view.y * 0.45, view.x, view.y), "tap"])

func _menu() -> void:
	draw_rect(Rect2(Vector2.ZERO, view), Color(0.01, 0.014, 0.025, 0.42))
	var center := view.x / 2 if portrait else 64.0
	var align := 0 if portrait else -1
	var y := view.y * 0.3
	var big := 62 if portrait else 104
	_text("JIU-JITSU", Vector2(center, y), big, TEXT, align)
	_text("LEGENDS", Vector2(center, y + big * 0.86), big, GOLD, align)
	_text("OPPONENT %d" % int(state.level), Vector2(center, y + big * 0.86 + 52), 22, DIM, align)
	_text(str(state.players[1].name).to_upper() + " · " + str(state.style).to_upper(), Vector2(center, y + big * 0.86 + 82), 27, TEXT, align)
	var rect := Rect2(center - (140 if portrait else 0), y + big * 0.86 + 108, 280, 72)
	_button(rect, "START MATCH", "start")
	var help := "Move, pick a gold move, then tap fast" if portrait else "WASD or arrows to move, number keys for moves, Space to win the scramble"
	_text(help, Vector2(center, rect.end.y + 38), 18, DIM, align)

func _result() -> void:
	var won: bool = state.winner == state.players[0].id
	var title := "DRAW" if state.winner == "draw" else ("VICTORY" if won else "DEFEAT")
	var y := view.y * 0.62
	draw_rect(Rect2(0, y - 92, view.x, 230), Color(0.02, 0.025, 0.04, 0.82))
	draw_rect(Rect2(0, y - 92, view.x, 4), GOLD if won else RED)
	_text(title, Vector2(view.x / 2, y), 88, GOLD if won else TEXT, 0)
	var how: String = "BY " + str(state.finish).to_upper() if state.finish != null else "%d TO %d ON POINTS" % [int(state.players[0].points), int(state.players[1].points)]
	_text(how, Vector2(view.x / 2, y + 34), 24, TEXT, 0)
	_button(Rect2(view.x / 2 - 140, y + 54, 280, 66), "NEXT OPPONENT" if won else "REMATCH", "start")

func _button(rect: Rect2, label: String, action: String) -> void:
	_panel(rect, GOLD, Color(1, 1, 1, 0.5))
	_text(label, rect.position + Vector2(rect.size.x / 2, rect.size.y / 2 + 11), 32, Color(0.08, 0.05, 0.02), 0)
	regions.append([rect, action])

func _panel(rect: Rect2, fill: Color, border: Color) -> void:
	var box := StyleBoxFlat.new()
	box.bg_color = fill
	box.border_color = border
	box.set_border_width_all(1)
	box.set_corner_radius_all(5)
	draw_style_box(box, rect)

# align: -1 left, 0 centre, 1 right
func _text(text: String, at: Vector2, size: int, color: Color, align: int) -> void:
	var width := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
	var x := at.x if align < 0 else (at.x - width / 2.0 if align == 0 else at.x - width)
	draw_string_outline(font, Vector2(x, at.y), text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, 4, Color(0, 0, 0, 0.45 * color.a))
	draw_string(font, Vector2(x, at.y), text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, color)