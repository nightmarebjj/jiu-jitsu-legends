extends Node3D
# Draws the live match in 3D. The original JJ Legends rules decide everything; this scene shows it and sends input back.

const Fighter = preload("res://fighter.gd")
const Poses = preload("res://poses.gd")
const Arena = preload("res://arena.gd")
const Hud = preload("res://hud.gd")
const SCALE := 64.0
const PREVIEW := ["standing", "half guard", "side control", "mount", "back control", "closed guard", "open guard", "knee on belly"]

var host: JavaScriptObject
var arena: Node3D
var hud: Control
var camera: Camera3D
var fighters: Array[Node3D] = []
var state := {}
var clock := 0.0
var last_position := "standing"
var last_phase := ""
var slam_in := -1.0
var slam_power := 0.0
var slam_age := 9.0
var shake := 0.0
var cam_pos := Vector3(0, 2.6, 7.5)
var cam_look := Vector3(0, 0.9, 0)
var stride: Array[float] = [0.0, 0.0]
var last_spot: Array[Vector3] = [Vector3.ZERO, Vector3.ZERO]
var speed: Array[float] = [0.0, 0.0]

func _ready() -> void:
	Input.emulate_mouse_from_touch = false
	arena = Arena.new()
	add_child(arena)
	for i in 2:
		var f := Fighter.new()
		add_child(f)
		if i == 0:
			f.setup(Color(0.76, 0.76, 0.74), Color(0.62, 0.61, 0.58), Color(0.16, 0.3, 0.72), Color(0.76, 0.52, 0.38), Color(0.1, 0.07, 0.05))
		else:
			f.setup(Color(0.12, 0.27, 0.62), Color(0.08, 0.17, 0.42), Color(0.4, 0.2, 0.1), Color(0.5, 0.32, 0.22), Color(0.04, 0.035, 0.035))
		fighters.append(f)
	camera = Camera3D.new()
	camera.fov = 42.0
	add_child(camera)
	camera.make_current()
	var layer := CanvasLayer.new()
	add_child(layer)
	hud = Hud.new()
	layer.add_child(hud)
	hud.pressed.connect(_action)
	if OS.has_feature("web"):
		host = JavaScriptBridge.get_interface("JJL")
		var ratio: float = host.dpr()
		hud.dpr = ratio
		get_viewport().scaling_3d_scale = minf(1.0, 1.5 / ratio)

func _action(action: String) -> void:
	if host == null:
		return
	if action == "start":
		host.start()
		last_position = "standing"
	elif action == "tap":
		host.tap()
		shake = maxf(shake, 0.12)
	elif action.begins_with("move:"):
		host.act(int(action.substr(5)))

func _unhandled_key_input(event: InputEvent) -> void:
	if not event.pressed or event.echo or state.is_empty():
		return
	var key: int = event.physical_keycode
	if key == KEY_SPACE or key == KEY_ENTER:
		if state.phase == "menu" or state.phase == "over":
			_action("start")
		elif state.contest != null:
			hud.tap_age = 0.0
			_action("tap")
	elif key >= KEY_0 and key <= KEY_9:
		_action("move:%d" % ((key - KEY_0 + 9) % 10))

func _process(delta: float) -> void:
	clock += delta
	if host == null:
		state = _preview_state()
	else:
		var move: Vector2 = Vector2(_axis(KEY_A, KEY_LEFT, KEY_D, KEY_RIGHT), _axis(KEY_W, KEY_UP, KEY_S, KEY_DOWN)) + hud.stick
		state = JSON.parse_string(str(host.step(delta, move.x, move.y)))
	hud.state = state
	for text in state.events:
		hud.show_message(str(text))
	_track_changes(delta)
	_pose_fighters(delta)
	_move_camera(delta)

func _axis(a: Key, b: Key, c: Key, d: Key) -> float:
	var back := Input.is_physical_key_pressed(a) or Input.is_physical_key_pressed(b)
	var ahead := Input.is_physical_key_pressed(c) or Input.is_physical_key_pressed(d)
	return float(ahead) - float(back)

func _track_changes(delta: float) -> void:
	var now: String = state.position
	if now != last_position:
		if last_position == "standing":
			slam_in = 0.62
			slam_power = 1.3
			slam_age = 0.0
		elif now != "standing":
			slam_in = 0.4
			slam_power = 0.5
		last_position = now
	var phase: String = state.phase
	if phase == "over" and last_phase == "fight":
		arena.celebrate()
	last_phase = phase
	slam_age += delta
	if slam_in > 0.0:
		slam_in -= delta
		if slam_in <= 0.0:
			arena.impact(_middle(), slam_power)
			shake = maxf(shake, slam_power * 0.8)

func _spot(i: int) -> Vector3:
	var p: Dictionary = state.players[i]
	return Vector3((float(p.x) - 450.0) / SCALE, 0, (float(p.y) - 250.0) / SCALE)

func _middle() -> Vector3:
	return (_spot(0) + _spot(1)) / 2.0

func _pose_fighters(delta: float) -> void:
	var spots := [_spot(0), _spot(1)]
	var contest = state.contest
	var on_ground: bool = state.position != "standing"
	var finish = state.finish
	var over: bool = state.phase == "over"
	for i in 2:
		var travelled: float = spots[i].distance_to(last_spot[i])
		speed[i] = lerpf(speed[i], minf(travelled / maxf(delta, 0.001), 4.0), 0.2)
		stride[i] += minf(travelled, 0.2) * 5.5
		last_spot[i] = spots[i]
	if on_ground:
		_pose_ground(delta, contest, finish, spots)
		return
	for i in 2:
		var own: Vector3 = spots[i]
		var other: Vector3 = spots[1 - i]
		var facing := (other - own).normalized()
		if facing.length() < 0.5:
			facing = Vector3.RIGHT if i == 0 else Vector3.LEFT
		var p: Dictionary = state.players[i]
		var kind := "ready"
		if over and state.winner != "draw":
			kind = "win" if state.winner == p.id else "lose"
		elif contest != null:
			if contest.attacker == p.id:
				kind = "clinch" if contest.move in ["Hip Throw", "Body Lock", "Arm Drag", "Foot Sweep", "Guard Pull"] else "shoot"
				own = other - facing * 0.72
			else:
				kind = "resist" if not contest.move in ["Hip Throw", "Body Lock", "Arm Drag", "Foot Sweep", "Guard Pull"] else "clinch"
		elif p.guardMove == "Sprawl":
			kind = "sprawl"
		var pose := _to_world(Poses.standing(kind), own, facing)
		_breathe(pose, i, contest != null)
		if contest == null and not over:
			_walk(pose, i, facing)
		fighters[i].blend_to(pose, 1.0 - exp(-13.0 * delta))

func _pose_ground(delta: float, contest, finish, spots: Array) -> void:
	var top_index := 0 if state.top == state.players[0].id else 1
	var bottom_index := 1 - top_index
	var axis: Vector3 = (spots[top_index] - spots[bottom_index]).normalized()
	if axis.length() < 0.5:
		axis = Vector3.RIGHT
	var center := _middle()
	var pair := Poses.ground(state.position)
	var poses: Array = [null, null]
	poses[bottom_index] = pair[0]
	poses[top_index] = pair[1]
	var move := ""
	var attacker := 0
	if contest != null and contest.kind == "sub":
		move = contest.move
		attacker = 0 if contest.attacker == state.players[0].id else 1
	elif finish != null:
		move = finish
		attacker = 0 if state.winner == state.players[0].id else 1
	if move != "":
		var hold := Poses.submission(move)
		if not hold.is_empty():
			poses[1 - attacker] = hold[0]
			poses[attacker] = hold[1]
		else:
			_grip(poses[attacker], poses[1 - attacker], move)
	for i in 2:
		var pose := _to_world(poses[i], center, axis)
		_breathe(pose, i, contest != null)
		if finish != null and i != attacker:
			# The tap-out.
			pose[3] = pose[1] + Vector3(0.1, 0.12 + 0.12 * absf(sin(clock * 11.0)), 0.4)
		if slam_age < 0.62:
			# Carry the opponent through the air before the landing.
			var lift := sin(slam_age / 0.62 * PI) * (0.95 if i == bottom_index else 0.4)
			for k in 7:
				if i == bottom_index or k < 5:
					pose[k].y += lift
		fighters[i].blend_to(pose, 1.0 - exp(-(9.0 if slam_age < 0.7 else 7.0) * delta))

func _grip(attack: Array[Vector3], victim: Array[Vector3], move: String) -> void:
	if move == "Guillotine":
		var neck := victim[1].lerp(victim[2], 0.6)
		attack[3] = neck + Vector3(0, -0.06, 0.07)
		attack[4] = neck + Vector3(0, -0.06, -0.05)
		victim[2] = victim[2].lerp(attack[1], 0.25)
	else:
		# Kimura: both hands control the wrist and fold it away from the body.
		var wrist := victim[1] + Vector3(0.12, 0.12, 0.38)
		victim[4] = wrist
		attack[3] = wrist + Vector3(0.05, 0.05, 0.03)
		attack[4] = wrist + Vector3(-0.07, 0.06, -0.03)

func _to_world(pose: Array[Vector3], origin: Vector3, axis: Vector3) -> Array[Vector3]:
	var side := axis.cross(Vector3.UP)
	var result: Array[Vector3] = []
	for i in pose.size():
		var v := pose[i]
		if i == 8:
			result.append(v)
			continue
		var turned := axis * v.x + Vector3.UP * v.y + side * v.z
		result.append(turned if i == 7 else origin + turned)
	return result

func _breathe(pose: Array[Vector3], i: int, straining: bool) -> void:
	var rate := 17.0 if straining else 2.6
	var size := 0.022 if straining else 0.012
	var wave := sin(clock * rate + i * 1.7) * size
	pose[1].y += wave
	pose[2].y += wave * 1.4
	pose[0] += Vector3(sin(clock * rate * 0.7 + i) * size * 0.8, 0, 0)
	pose[3].y += wave * 1.5
	pose[4].y -= wave * 1.2

func _walk(pose: Array[Vector3], i: int, facing: Vector3) -> void:
	var amount := clampf(speed[i] / 3.0, 0.0, 1.0)
	var velocity_dir := facing
	var p: Dictionary = state.players[i]
	velocity_dir = Vector3(cos(float(p.angle)), 0, sin(float(p.angle)))
	for foot in 2:
		var phase := stride[i] + foot * PI
		pose[5 + foot] += velocity_dir * sin(phase) * 0.2 * amount
		pose[5 + foot].y += maxf(0.0, cos(phase)) * 0.13 * amount
	pose[0].y += absf(sin(stride[i])) * 0.03 * amount

func _move_camera(delta: float) -> void:
	var middle := _middle()
	var gap := _spot(0).distance_to(_spot(1))
	var wide := get_viewport().get_visible_rect().size
	var tall := clampf(wide.y / maxf(wide.x, 1.0), 0.5, 2.2)
	var distance := clampf(3.6 + gap * 0.85, 4.4, 9.5)
	var height := 1.75
	var look := middle + Vector3(0, 0.75, 0)
	var swing := sin(clock * 0.16) * 0.22
	var ease_speed := 2.8
	if state.position != "standing":
		distance = 3.1
		height = 1.05
		look = middle + Vector3(0, 0.28, 0)
	if state.contest != null:
		distance *= 0.9
		look.y -= 0.22
		swing += sin(clock * 0.8) * 0.12
	if state.phase == "menu":
		distance = 4.8
		height = 1.35
		swing = 0.3 + sin(clock * 0.2) * 0.18
		look = middle + Vector3(-0.9 if tall < 1.0 else 0.0, 0.85, 0)
	elif state.phase == "over":
		distance = 3.3
		height = 1.1
		swing = sin(clock * 0.35) * 0.7
		look.y += -0.25
	if tall > 1.0:
		distance *= 1.0 + (tall - 1.0) * 0.55
	var wanted := middle + Vector3(sin(swing) * distance, height + distance * 0.12, cos(swing) * distance)
	var weight := 1.0 - exp(-ease_speed * delta)
	cam_pos = cam_pos.lerp(wanted, weight)
	cam_look = cam_look.lerp(look, weight)
	shake = move_toward(shake, 0.0, delta * 2.4)
	var jolt := Vector3(sin(clock * 71.0), sin(clock * 83.0 + 1.0), 0) * shake * shake * 0.09
	camera.look_at_from_position(cam_pos + jolt, cam_look + jolt * 0.5, Vector3.UP)

# Lets the scene run inside the Godot editor, where the web page's match rules are not present.
func _preview_state() -> Dictionary:
	var kind: String = PREVIEW[int(clock / 3.0) % PREVIEW.size()]
	var people := []
	for i in 2:
		people.append({"id": str(i), "name": "Preview", "x": 420 + i * 60, "y": 250, "angle": 0.0, "energy": 80, "max": 100, "points": 0, "guardMove": null})
	return {"phase": "fight", "time": 4.0, "remaining": 60, "position": kind, "top": "0", "players": people, "contest": null, "winner": null, "finish": null, "events": [], "moves": [], "level": 1, "style": ""}