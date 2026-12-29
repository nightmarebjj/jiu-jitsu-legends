extends Node3D

const MOVE_SPEED := 6.0
const JUMP_VELOCITY := 7.8
const MOUSE_SENSITIVITY := 0.0025

var player: CharacterBody3D
var current_vehicle: CharacterBody3D
var vehicle_speed := 0.0
var vehicle_crash_count := 0
var camera_pivot: Node3D
var camera: Camera3D
var course_label: Label
var gym_popup: PanelContainer
var gym_popup_title: Label
var gym_popup_body: Label
var checkpoint_reached := false
var course_complete := false
var in_village := false
var inside_building := false
var nearby_building := ""
var current_building_root: Node3D
var villagers: Array[Dictionary] = []
var dojo_opponent: Node3D
var dojo_sparring_active := false
var dojo_sparring_exchange := 0
var dojo_challenge_started := false
var dojo_challenge_complete := false
var dojo_spar_exchanges := 0
var dojo_coach_lessons := 0
var dojo_gi_style := 0
var prototype_rating := 0
var checkpoint_saved := false
var explored_cells: Dictionary = {}
var last_map_center := ""
var explorer_map
var explore_http: HTTPRequest
var explore_timer: Timer
var explore_online_token := ""
var explore_api_url := ""
var explore_request_pending := false
var explore_room_code := ""
var explore_remote_players: Dictionary = {}
# Keep the JavaScript callback alive for the lifetime of the Web export.
var online_keyboard_callback: JavaScriptObject
var online_battle_mode := false
var online_battle_fighters: Array[Dictionary] = []

func _ready() -> void:
	_setup_input()
	_setup_online_keyboard_bridge()
	if _is_embedded_online_battle():
		_setup_online_battle()
		return
	_build_environment()
	_build_village()
	# Spawn inside the dojo so its coach, records, and fighter studio are immediately usable.
	in_village = true
	inside_building = true
	nearby_building = "NeighborhoodDojo"
	_create_player()
	player.position = Vector3(0.0, 1.2, 68.0)
	current_building_root = get_node_or_null("NeighborhoodDojo")
	var starting_roof := current_building_root.get_node_or_null("DojoRoof") as StaticBody3D if current_building_root else null
	if starting_roof:
		starting_roof.visible = false
		starting_roof.collision_layer = 0
		starting_roof.collision_mask = 0
	_create_hud()
	_load_progress()
	_setup_explore_multiplayer()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _input(event: InputEvent) -> void:
	# Explicitly route clicks/taps to picker controls. Use canvas transforms so
	# hit testing remains correct when the Web canvas is scaled or letterboxed.
	if (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or event is InputEventScreenTouch and event.pressed:
		if gym_popup != null and gym_popup.visible:
			var pointer_position: Vector2 = event.position
			for index in range(4):
				var color_name: String = ["White", "Red", "Black", "Blue"][index]
				var color_button := gym_popup.find_child("GiColor" + color_name + "Button", true, false) as Button
				if color_button and color_button.visible and _picker_control_hit(color_button, pointer_position):
					_select_gi_color(index)
					get_viewport().set_input_as_handled()
					return
			var close_button := gym_popup.find_child("GiPickerCloseButton", true, false) as Button
			if close_button and close_button.visible and _picker_control_hit(close_button, pointer_position):
				_close_gym_popup()
				get_viewport().set_input_as_handled()
				return
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		camera_pivot.rotate_y(-event.relative.x * MOUSE_SENSITIVITY)
	elif event is InputEventScreenDrag:
		# Finger-drag rotates only horizontally; there is deliberately no vertical look.
		camera_pivot.rotate_y(-event.relative.x * MOUSE_SENSITIVITY * 1.8)

	if event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_E:
			if gym_popup != null and gym_popup.visible:
				_close_gym_popup()
				get_viewport().set_input_as_handled()
				return
			elif in_village:
				_interact_with_building()
				return
		if event.is_action_pressed('ui_cancel') and gym_popup != null and gym_popup.visible:
			_close_gym_popup()
			get_viewport().set_input_as_handled()
			return

func _setup_online_keyboard_bridge() -> void:
	if not OS.has_feature("web"):
		return
	# The parent lobby forwards keys into this callback. Relying only on iframe
	# focus made movement depend on which element happened to own keyboard focus.
	online_keyboard_callback = JavaScriptBridge.create_callback(_on_online_keyboard_input)
	var browser_window := JavaScriptBridge.get_interface("window")
	if browser_window:
		browser_window.set("__JJL_GODOT_ONLINE_KEY__", online_keyboard_callback)


func _on_online_keyboard_input(args: Array) -> void:
	if args.size() < 2:
		return
	var pressed := bool(args[0])
	var code := str(args[1])
	var key_code := KEY_NONE
	match code:
		"KeyW": key_code = KEY_W
		"KeyA": key_code = KEY_A
		"KeyS": key_code = KEY_S
		"KeyD": key_code = KEY_D
		"ArrowUp": key_code = KEY_UP
		"ArrowDown": key_code = KEY_DOWN
		"ArrowLeft": key_code = KEY_LEFT
		"ArrowRight": key_code = KEY_RIGHT
		"Space": key_code = KEY_SPACE
		_:
			return
	var key_event := InputEventKey.new()
	key_event.physical_keycode = key_code
	key_event.pressed = pressed
	if args.size() > 3:
		key_event.echo = bool(args[3])
	Input.parse_input_event(key_event)


func _picker_control_hit(control: Control, viewport_position: Vector2) -> bool:
	if control == null or not control.is_visible_in_tree() or control.size.x <= 0.0 or control.size.y <= 0.0:
		return false
	var local_position: Vector2 = control.get_global_transform_with_canvas().affine_inverse() * viewport_position
	return Rect2(Vector2.ZERO, control.size).has_point(local_position)

func _unhandled_input(event: InputEvent) -> void:
	# GUI buttons get first chance to process clicks. Only recapture after the
	# GUI has declined the click, and never while a popup is visible.
	if gym_popup != null and gym_popup.visible:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		return
	if event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif event is InputEventMouseButton and event.pressed and Input.mouse_mode == Input.MOUSE_MODE_VISIBLE:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func _is_embedded_online_battle() -> bool:
	if not OS.has_feature("web"):
		return false
	return bool(JavaScriptBridge.eval("Boolean(window.parent !== window && window.parent.JJLApp?.isOnline?.())"))


func _setup_online_battle() -> void:
	online_battle_mode = true
	_build_environment()
	var floor_mesh := MeshInstance3D.new()
	var mat_mesh := PlaneMesh.new()
	mat_mesh.size = Vector2(22.0, 14.0)
	floor_mesh.mesh = mat_mesh
	var mat_material := StandardMaterial3D.new()
	mat_material.albedo_color = Color(0.16, 0.34, 0.28)
	mat_material.roughness = 0.96
	floor_mesh.material_override = mat_material
	floor_mesh.position.y = -0.08
	add_child(floor_mesh)
	for edge in [Vector3(0, 0.02, -6.8), Vector3(0, 0.02, 6.8)]:
		var line := MeshInstance3D.new()
		var line_mesh := BoxMesh.new()
		line_mesh.size = Vector3(21.0, 0.035, 0.09)
		line.mesh = line_mesh
		line.position = edge
		var line_material := StandardMaterial3D.new()
		line_material.albedo_color = Color(0.92, 0.83, 0.59)
		line.material_override = line_material
		add_child(line)
	for index in range(2):
		var fighter_color := Color(0.87, 0.88, 0.91) if index == 0 else Color(0.14, 0.34, 0.78)
		online_battle_fighters.append(_create_online_fighter("Fighter" + str(index + 1), fighter_color))
	camera = Camera3D.new()
	camera.position = Vector3(0, 15.5, 17.0)
	camera.fov = 43.0
	add_child(camera)
	camera.look_at(Vector3(0, 0.7, 0), Vector3.UP)
	camera.current = true


func _create_online_fighter(label_text: String, gi_color: Color) -> Dictionary:
	var root := Node3D.new()
	root.name = label_text
	add_child(root)
	var gi := StandardMaterial3D.new()
	gi.albedo_color = gi_color
	gi.roughness = 0.9
	var skin := StandardMaterial3D.new()
	skin.albedo_color = Color(0.66, 0.45, 0.32)
	var belt_material := StandardMaterial3D.new()
	belt_material.albedo_color = Color(0.1, 0.1, 0.13) if gi_color.b > 0.5 else Color(0.84, 0.72, 0.22)
	var torso := MeshInstance3D.new()
	var torso_mesh := CapsuleMesh.new()
	torso_mesh.radius = 0.38
	torso_mesh.height = 1.12
	torso.mesh = torso_mesh
	torso.position.y = 1.35
	torso.material_override = gi
	root.add_child(torso)
	var head := MeshInstance3D.new()
	var head_mesh := SphereMesh.new()
	head_mesh.radius = 0.245
	head_mesh.height = 0.49
	head.mesh = head_mesh
	head.position = Vector3(0, 2.13, 0)
	head.material_override = skin
	root.add_child(head)
	var belt_mesh_instance := MeshInstance3D.new()
	var belt_mesh := BoxMesh.new()
	belt_mesh.size = Vector3(0.82, 0.12, 0.46)
	belt_mesh_instance.mesh = belt_mesh
	belt_mesh_instance.position.y = 1.03
	belt_mesh_instance.material_override = belt_material
	root.add_child(belt_mesh_instance)
	var limbs: Array[Node3D] = []
	for side in [-1.0, 1.0]:
		var arm := MeshInstance3D.new()
		var arm_mesh := CapsuleMesh.new()
		arm_mesh.radius = 0.12
		arm_mesh.height = 0.78
		arm.mesh = arm_mesh
		arm.position = Vector3(side * 0.48, 1.38, 0)
		arm.material_override = gi
		root.add_child(arm)
		limbs.append(arm)
		var leg := MeshInstance3D.new()
		var leg_mesh := CapsuleMesh.new()
		leg_mesh.radius = 0.16
		leg_mesh.height = 0.84
		leg.mesh = leg_mesh
		leg.position = Vector3(side * 0.19, 0.47, 0)
		leg.material_override = gi
		root.add_child(leg)
		limbs.append(leg)
	var name_tag := Label3D.new()
	name_tag.text = label_text
	name_tag.position = Vector3(0, 2.65, 0)
	name_tag.font_size = 30
	name_tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	name_tag.no_depth_test = true
	root.add_child(name_tag)
	return {"root": root, "limbs": limbs, "torso": torso, "head": head, "last_position": Vector2.ZERO, "label": name_tag, "last_anim": "idle"}


func _update_online_battle(delta: float) -> void:
	var raw: Variant = JavaScriptBridge.eval("window.JJL ? window.JJL.step(" + str(delta) + ",0,0) : ''")
	var snapshot: Variant = JSON.parse_string(str(raw))
	if not snapshot is Dictionary:
		return
	var players: Array = snapshot.get("players", [])
	for index in range(min(players.size(), online_battle_fighters.size())):
		var data: Variant = players[index]
		if not data is Dictionary:
			continue
		var fighter: Dictionary = online_battle_fighters[index]
		var root: Node3D = fighter.root
		var screen_x := float(data.get("x", 450.0))
		var screen_y := float(data.get("y", 250.0))
		var target := Vector3((screen_x - 450.0) * 0.025, 0.0, (screen_y - 250.0) * 0.025)
		root.position.x = lerp(root.position.x, target.x, 1.0 - exp(-20.0 * delta))
		root.position.z = lerp(root.position.z, target.z, 1.0 - exp(-20.0 * delta))
		var grounded := bool(data.get("ground", false))
		var is_top := str(data.get("position", "")).begins_with("Top")
		var base_angle := -float(data.get("angle", 0.0))
		root.rotation.y = lerp_angle(root.rotation.y, base_angle, 1.0 - exp(-18.0 * delta))
		root.rotation.x = lerp_angle(root.rotation.x, PI * 0.5 if grounded else 0.0, 1.0 - exp(-12.0 * delta))
		root.rotation.z = lerp_angle(root.rotation.z, (0.12 if is_top else -0.12) if grounded else 0.0, 1.0 - exp(-12.0 * delta))
		root.position.y = lerp(root.position.y, 0.38 if grounded else 0.0, 1.0 - exp(-14.0 * delta))
		var previous: Vector2 = fighter.last_position
		var moved := Vector2(screen_x, screen_y).distance_to(previous) > 0.2
		var phase := Time.get_ticks_msec() / 115.0 + float(index) * PI
		var limbs: Array = fighter.limbs
		for limb_index in range(limbs.size()):
			var limb: Node3D = limbs[limb_index]
			var swing := sin(phase + float(limb_index % 2) * PI) * 0.42 if moved and not grounded else 0.0
			if grounded:
				limb.rotation.x = 0.55 if limb_index % 2 == 0 else -0.28
				limb.rotation.z = sin(phase * 0.35 + float(limb_index)) * 0.08
			else:
				limb.rotation.x = swing if limb_index % 2 == 1 else -swing * 0.65
				limb.rotation.z = 0.0
		var label: Label3D = fighter.label
		label.text = str(data.get("name", "Fighter " + str(index + 1)))
		var anim := str(data.get("anim", "idle"))
		var effect_time := float(data.get("fx", 0.0))
		var torso: Node3D = fighter.torso
		var head: Node3D = fighter.head
		var hit_pulse := sin(Time.get_ticks_msec() / 45.0) * 0.10 if effect_time > 0.0 and anim == "hit" else 0.0
		torso.rotation.z = hit_pulse
		head.rotation.z = -hit_pulse * 0.5
		fighter.last_position = Vector2(screen_x, screen_y)
		fighter.last_anim = anim


func _process(delta: float) -> void:
	if online_battle_mode:
		_update_online_battle(delta)
		return
	for villager in villagers:
		var npc: Node3D = villager.node
		var phase: float = villager.phase
		npc.position.x = villager.origin.x + sin(Time.get_ticks_msec() / 1800.0 + phase) * villager.range
		npc.position.z = villager.origin.z + cos(Time.get_ticks_msec() / 2300.0 + phase) * 1.2
		var walk_phase := Time.get_ticks_msec() / 240.0 + phase
		var left_arm := npc.get_node_or_null("LeftSleeve") as Node3D
		var right_arm := npc.get_node_or_null("RightSleeve") as Node3D
		var left_leg := npc.get_node_or_null("LeftPants") as Node3D
		var right_leg := npc.get_node_or_null("RightPants") as Node3D
		if left_arm and right_arm and left_leg and right_leg:
			left_arm.rotation.z = sin(walk_phase) * 0.22
			right_arm.rotation.z = -sin(walk_phase) * 0.22
			left_leg.rotation.x = sin(walk_phase) * 0.16
			right_leg.rotation.x = -sin(walk_phase) * 0.16
		if abs(cos(Time.get_ticks_msec() / 1800.0 + phase)) > 0.15:
			npc.rotation.y = PI / 2.0 if cos(Time.get_ticks_msec() / 1800.0 + phase) > 0 else -PI / 2.0
	_update_remote_explore_players(delta)

	if online_battle_mode:
		return
	if player == null:
		return
	if current_vehicle:
		_update_vehicle_drive(delta)
		return
	if not player.is_on_floor():
		player.velocity.y -= 22.0 * delta
	elif Input.is_action_just_pressed("jump"):
		player.velocity.y = JUMP_VELOCITY

	# Read the same directional controls used by the vehicle. Positive Y means forward.
	var controls := _get_directional_controls()
	var forward := -camera_pivot.global_basis.z
	var right := camera_pivot.global_basis.x
	var direction := (right * controls.x + forward * controls.y).normalized()
	if direction.length() > 0.01:
		player.velocity.x = direction.x * MOVE_SPEED
		player.velocity.z = direction.z * MOVE_SPEED
		player.rotation.y = lerp_angle(player.rotation.y, atan2(-direction.x, -direction.z), delta * 10.0)
	else:
		player.velocity.x = move_toward(player.velocity.x, 0.0, MOVE_SPEED * 5.0 * delta)
		player.velocity.z = move_toward(player.velocity.z, 0.0, MOVE_SPEED * 5.0 * delta)

	player.move_and_slide()
	camera_pivot.global_position = camera_pivot.global_position.lerp(player.global_position + Vector3(0, 1.5, 0), 1.0 - exp(-8.0 * delta))
	_update_exploration_map()
	if not in_village:
		_update_hud()
	else:
		_update_village_hud()

	if player.global_position.y < -3.0:
		player.global_position = Vector3(0, 1.2, 58) if inside_building else Vector3(0, 1.2, 48)
		inside_building = false
		nearby_building = ""
		current_building_root = null
		player.velocity = Vector3.ZERO
		course_label.text = "You fell! Back to the last checkpoint."


func _setup_explore_multiplayer() -> void:
	if not OS.has_feature("web"):
		return
	var token_value: Variant = JavaScriptBridge.eval("(()=>{const id=new URLSearchParams(window.location.search).get('worldId');if(id){const exact=localStorage.getItem('jjlOnlineToken:'+id);if(exact)return exact;}for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('jjlOnlineToken:'))return localStorage.getItem(k)||'';}return localStorage.getItem('jjlOnlineToken')||'';})()")
	var origin_value: Variant = JavaScriptBridge.eval("window.location.origin")
	var room_value: Variant = JavaScriptBridge.eval("new URLSearchParams(window.location.search).get('roomCode')||''")
	explore_room_code = str(room_value).strip_edges().to_upper()
	explore_online_token = str(token_value).strip_edges()
	explore_api_url = str(origin_value).strip_edges() + "/api/online"
	if explore_online_token.is_empty() or explore_api_url.begins_with("/"):
		course_label.text = "JJ WORLD  |  CONNECT THROUGH ONLINE PLAY TO SEE OTHER PLAYERS"
		return
	explore_http = HTTPRequest.new()
	explore_http.timeout = 8.0
	add_child(explore_http)
	explore_http.request_completed.connect(_on_explore_network_completed)
	explore_timer = Timer.new()
	explore_timer.wait_time = 0.9
	explore_timer.autostart = true
	add_child(explore_timer)
	explore_timer.timeout.connect(_send_explore_position)
	_send_explore_position()


func _send_explore_position() -> void:
	if not explore_http or explore_request_pending:
		return
	if explore_online_token.is_empty() or not player:
		return
	var gi_color := "#e8e8e8"
	var gi_mesh := player.get_node_or_null("GiJacket") as MeshInstance3D
	if gi_mesh and gi_mesh.material_override is StandardMaterial3D:
		gi_color = (gi_mesh.material_override as StandardMaterial3D).albedo_color.to_html(false)
	var payload := {
		"action": "explore-position",
		"roomCode": explore_room_code,
		"x": player.global_position.x,
		"y": player.global_position.y,
		"z": player.global_position.z,
		"yaw": player.rotation.y,
		"color": gi_color
	}
	var headers := PackedStringArray([
		"Content-Type: application/json",
		"Authorization: Bearer " + explore_online_token
	])
	var error := explore_http.request(explore_api_url, headers, HTTPClient.METHOD_POST, JSON.stringify(payload))
	if error != OK:
		push_warning("Explore multiplayer request could not start: %s" % error)
	else:
		explore_request_pending = true


func _on_explore_network_completed(result: int, response_code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	explore_request_pending = false
	if result != HTTPRequest.RESULT_SUCCESS or response_code != 200:
		if response_code == 401:
			explore_online_token = ""
			if explore_timer:
				explore_timer.stop()
			course_label.text = "ONLINE SESSION EXPIRED  |  REOPEN ONLINE PLAY TO RECONNECT"
		return
	var parsed: Variant = JSON.parse_string(body.get_string_from_utf8())
	if not parsed is Dictionary:
		return
	for entry in parsed.get("explorePlayers", []):
		if not entry is Dictionary:
			continue
		var remote_id := str(entry.get("id", ""))
		if remote_id.is_empty():
			continue
		var remote: Node3D = explore_remote_players.get(remote_id)
		if not remote:
			remote = Node3D.new()
			remote.name = "OnlineFighter_" + remote_id
			add_child(remote)
			_create_opponent_visual(remote)
			var name_tag := Label3D.new()
			name_tag.name = "PlayerName"
			name_tag.text = str(entry.get("name", "Fighter"))
			name_tag.position = Vector3(0, 2.05, 0)
			name_tag.font_size = 24
			name_tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
			name_tag.no_depth_test = true
			remote.add_child(name_tag)
			explore_remote_players[remote_id] = remote
		remote.set_meta("target_position", Vector3(float(entry.get("x", 0.0)), float(entry.get("y", 0.0)), float(entry.get("z", 0.0))))
		remote.set_meta("target_yaw", float(entry.get("yaw", 0.0)))
		var remote_body := remote.get_node_or_null("BlueGiBody") as MeshInstance3D
		if remote_body and remote_body.material_override is StandardMaterial3D:
			(remote_body.material_override as StandardMaterial3D).albedo_color = Color.from_string(str(entry.get("color", "#3155aa")), Color(0.18, 0.28, 0.58))
		var label := remote.get_node_or_null("PlayerName") as Label3D
		if label:
			label.text = str(entry.get("name", "Fighter"))
	var visible_ids: Dictionary = {}
	for entry in parsed.get("explorePlayers", []):
		if entry is Dictionary:
			visible_ids[str(entry.get("id", ""))] = true
	for remote_id in explore_remote_players.keys():
		if not visible_ids.has(remote_id):
			var stale: Node3D = explore_remote_players[remote_id]
			if is_instance_valid(stale):
				stale.queue_free()
			explore_remote_players.erase(remote_id)


func _update_remote_explore_players(delta: float) -> void:
	for remote_value in explore_remote_players.values():
		var remote := remote_value as Node3D
		if not is_instance_valid(remote):
			continue
		var target: Vector3 = remote.get_meta("target_position", remote.global_position)
		remote.global_position = remote.global_position.lerp(target, 1.0 - exp(-10.0 * delta))
		remote.rotation.y = lerp_angle(remote.rotation.y, float(remote.get_meta("target_yaw", 0.0)), 1.0 - exp(-10.0 * delta))


func _load_progress() -> void:
	var save := ConfigFile.new()
	if save.load("user://jj_legends_progress.cfg") != OK:
		return
	prototype_rating = int(save.get_value("career", "rating", 0))
	course_complete = bool(save.get_value("progress", "creek_complete", false))
	dojo_challenge_started = bool(save.get_value("gyms", "neighborhood_attempted", false))
	dojo_challenge_complete = bool(save.get_value("gyms", "neighborhood_complete", false))
	dojo_spar_exchanges = int(save.get_value("gyms", "spar_exchanges", 0))
	dojo_coach_lessons = int(save.get_value("gyms", "coach_lessons", 0))
	dojo_gi_style = int(save.get_value("gyms", "gi_style", 0))
	checkpoint_saved = bool(save.get_value("progress", "checkpoint_reached", false))
	checkpoint_reached = checkpoint_saved
	for cell_key in save.get_value("map", "explored_cells", PackedStringArray()):
		explored_cells[String(cell_key)] = true
	if explorer_map:
		explorer_map.queue_redraw()
	_apply_saved_gi_style()

func _apply_saved_gi_style() -> void:
	if player == null:
		return
	var gi_colors := [
		Color(0.92, 0.92, 0.88), # White
		Color(0.68, 0.18, 0.2), # Red
		Color(0.12, 0.12, 0.14), # Black
		Color(0.16, 0.28, 0.68) # Blue
	]
	var selected_color: Color = gi_colors[clampi(dojo_gi_style, 0, gi_colors.size() - 1)]
	# Apply the chosen color to every gi piece, not just the jacket body.
	for piece_name in ["GiJacket", "GiLeftSleeve", "GiRightSleeve", "GiLeftPants", "GiRightPants", "GiLeftLapels", "GiRightLapels", "GiCollar"]:
		var piece := player.get_node_or_null(piece_name) as MeshInstance3D
		if piece:
			var material := piece.material_override as StandardMaterial3D
			if material == null:
				material = StandardMaterial3D.new()
				piece.material_override = material
			material.albedo_color = selected_color

func _save_progress() -> void:
	var save := ConfigFile.new()
	save.set_value("progress", "creek_complete", course_complete)
	save.set_value("gyms", "neighborhood_attempted", dojo_challenge_started)
	save.set_value("gyms", "neighborhood_complete", dojo_challenge_complete)
	save.set_value("gyms", "spar_exchanges", dojo_spar_exchanges)
	save.set_value("gyms", "coach_lessons", dojo_coach_lessons)
	save.set_value("gyms", "gi_style", dojo_gi_style)
	save.set_value("progress", "checkpoint_reached", checkpoint_saved)
	save.set_value("map", "explored_cells", PackedStringArray(explored_cells.keys()))
	var error := save.save("user://jj_legends_progress.cfg")
	if error != OK:
		push_warning("Could not save JJ Legends progress: %s" % error_string(error))

func _update_exploration_map() -> void:
	if player == null:
		return
	# Reveal a 48 m diameter around the player; everything else stays black.
	var center_x := int(floor(player.global_position.x / 4.0))
	var center_z := int(floor(player.global_position.z / 4.0))
	var center_key := "%d:%d" % [center_x, center_z]
	if center_key != last_map_center:
		last_map_center = center_key
		var changed := false
		for x in range(center_x - 6, center_x + 7):
			for z in range(center_z - 6, center_z + 7):
				var world_center := Vector2((x + 0.5) * 4.0, (z + 0.5) * 4.0)
				if world_center.distance_to(Vector2(player.global_position.x, player.global_position.z)) <= 24.0:
					var key := "%d:%d" % [x, z]
					if not explored_cells.has(key):
						explored_cells[key] = true
						changed = true
		if changed:
			_save_progress()
	if explorer_map:
		explorer_map.queue_redraw()

class ExplorerMap extends Control:
	var player_ref: Node3D
	var explored: Dictionary
	const RANGE_METERS := 24.0
	const CELL_METERS := 4.0

	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.015, 0.02, 0.025, 0.94), true)
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.72, 0.78, 0.82, 0.9), false, 2.0)
		if player_ref == null:
			return
		var center := size * 0.5
		var scale_factor := size.x / (RANGE_METERS * 2.0)
		var player_x := player_ref.global_position.x
		var player_z := player_ref.global_position.z
		for key in explored.keys():
			var parts := String(key).split(":")
			if parts.size() != 2:
				continue
			var cell_x := int(parts[0])
			var cell_z := int(parts[1])
			var wx := (cell_x + 0.5) * CELL_METERS
			var wz := (cell_z + 0.5) * CELL_METERS
			var offset := Vector2(wx - player_x, wz - player_z)
			if offset.length() > RANGE_METERS:
				continue
			var rect_pos := center + Vector2(offset.x, offset.y) * scale_factor - Vector2.ONE * (CELL_METERS * scale_factor * 0.5)
			var tile_color := Color(0.25, 0.42, 0.24, 0.95)
			if wx > 22.0 and wx < 38.0 and wz > -30.0 and wz < 38.0:
				tile_color = Color(0.34, 0.36, 0.37, 0.98)
			draw_rect(Rect2(rect_pos, Vector2.ONE * CELL_METERS * scale_factor), tile_color, true)
		draw_circle(center, 5.0, Color(0.25, 0.75, 1.0))
		draw_line(center + Vector2(-8, 0), center + Vector2(8, 0), Color.WHITE, 2.0)
		draw_line(center + Vector2(0, -8), center + Vector2(0, 8), Color.WHITE, 2.0)

func _get_directional_controls() -> Vector2:
	return Vector2(
		Input.get_action_strength("move_right") - Input.get_action_strength("move_left"),
		Input.get_action_strength("move_forward") - Input.get_action_strength("move_back")
	)


func _setup_input() -> void:
	_add_key_action("move_forward", KEY_W)
	_add_key_action("move_forward", KEY_UP)
	_add_key_action("move_back", KEY_S)
	_add_key_action("move_back", KEY_DOWN)
	_add_key_action("move_left", KEY_A)
	_add_key_action("move_left", KEY_LEFT)
	_add_key_action("move_right", KEY_D)
	_add_key_action("move_right", KEY_RIGHT)
	_add_key_action("jump", KEY_SPACE)

func _add_key_action(action_name: String, key_code: Key) -> void:
	if not InputMap.has_action(action_name):
		InputMap.add_action(action_name)
	var event := InputEventKey.new()
	event.physical_keycode = key_code
	InputMap.action_add_event(action_name, event)

func _build_environment() -> void:
	var world_env := WorldEnvironment.new()
	var environment := Environment.new()
	environment.background_mode = Environment.BG_SKY
	environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	environment.fog_enabled = true
	environment.fog_light_color = Color(0.63, 0.73, 0.78)
	environment.fog_density = 0.0018
	environment.adjustment_enabled = true
	environment.adjustment_saturation = 1.08
	environment.sky = Sky.new()
	environment.sky.sky_material = ProceduralSkyMaterial.new()
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color(0.72, 0.82, 0.91)
	environment.ambient_light_energy = 0.8
	world_env.environment = environment
	add_child(world_env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48, -25, 0)
	sun.light_energy = 1.2
	sun.shadow_enabled = false
	add_child(sun)

func _build_course() -> void:
	_add_box("StartBank", Vector3(0, -0.25, 5), Vector3(20, 0.5, 18), Color(0.30, 0.48, 0.24))
	_add_box("FinishBank", Vector3(0, -0.25, -31), Vector3(20, 0.5, 20), Color(0.30, 0.48, 0.24))
	_add_box("CreekBed", Vector3(0, -0.65, -13), Vector3(17, 0.2, 20), Color(0.18, 0.30, 0.28), false)
	var water := MeshInstance3D.new()
	var water_mesh := BoxMesh.new()
	water_mesh.size = Vector3(16.5, 0.08, 19.5)
	water.mesh = water_mesh
	water.position = Vector3(0, -0.38, -13)
	var water_mat := StandardMaterial3D.new()
	water_mat.albedo_color = Color(0.08, 0.48, 0.63, 0.82)
	water_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	water_mat.roughness = 0.18
	water.material_override = water_mat
	add_child(water)

	var stones := [
		Vector3(-0.5, 0.25, -5.0),
		Vector3(0.6, 0.25, -9.0),
		Vector3(-0.55, 0.25, -13.0),
		Vector3(0.55, 0.25, -17.0),
		Vector3(0.0, 0.25, -21.0)
	]
	for index in stones.size():
		_add_stone("CreekStone%d" % index, stones[index])

	_add_box("CheckpointMarker", Vector3(0, 1.3, 2.0), Vector3(4.0, 2.6, 0.18), Color(0.95, 0.78, 0.22), false)
	_add_log(Vector3(0.0, 0.58, 0.0))
	_add_box("FinishMarker", Vector3(0, 1.4, -34.0), Vector3(6.0, 2.8, 0.22), Color(0.95, 0.72, 0.18), false)
	# Creek-side forest dressing: trees, stones and reeds frame the actual jump route.
	for tree_z in [-4.0, -12.0, -20.0, -28.0, -36.0]:
		_add_tree(Vector3(-8.6, 0, tree_z))
		_add_tree(Vector3(8.6, 0, tree_z - 2.0))
	for bank_z in [-6.0, -11.0, -16.0, -22.0, -27.0]:
		for bank_x in [-7.3, 7.3]:
			var creek_rock := MeshInstance3D.new()
			var creek_rock_mesh := SphereMesh.new()
			creek_rock_mesh.radius = 0.65
			creek_rock_mesh.height = 0.55
			creek_rock.mesh = creek_rock_mesh
			creek_rock.position = Vector3(bank_x, 0.05, bank_z)
			creek_rock.scale = Vector3(1.25, 0.7, 0.85)
			var creek_rock_mat := StandardMaterial3D.new()
			creek_rock_mat.albedo_color = Color(0.39, 0.43, 0.4)
			creek_rock_mat.roughness = 1.0
			creek_rock.material_override = creek_rock_mat
			add_child(creek_rock)
	for reed_z in [-7.0, -10.0, -14.0, -18.0, -23.0]:
		for reed_x in [-6.8, 6.8]:
			var reed := MeshInstance3D.new()
			var reed_mesh := CylinderMesh.new()
			reed_mesh.top_radius = 0.035
			reed_mesh.bottom_radius = 0.075
			reed_mesh.height = 1.0
			reed.mesh = reed_mesh
			reed.position = Vector3(reed_x, 0.5, reed_z)
			var reed_mat := StandardMaterial3D.new()
			reed_mat.albedo_color = Color(0.48, 0.55, 0.29)
			reed.material_override = reed_mat
			add_child(reed)

func _build_village() -> void:
	# Original JiuJitsu Village footprint: central dojo, town square, market,
	# park/pond, main streets and the same twelve residential plots.
	_add_box("VillageGrass", Vector3(0, -0.35, 48), Vector3(230, 0.7, 190), Color(0.36, 0.53, 0.30))
	_add_box("MainRoadNorth", Vector3(0, 0.015, 27), Vector3(220, 0.08, 13), Color(0.19, 0.21, 0.23), false)
	_add_box("MainRoadSouth", Vector3(0, 0.015, 60), Vector3(220, 0.08, 11), Color(0.19, 0.21, 0.23), false)
	_add_box("AcademyAvenue", Vector3(-5, 0.015, 45), Vector3(10, 0.08, 95), Color(0.19, 0.21, 0.23), false)
	for road_z in [35.0, 54.0, 86.0, 118.0]:
		_add_box("ResidentialSidewalk", Vector3(0, 0.06, road_z), Vector3(220, 0.12, 2.25), Color(0.65, 0.64, 0.59), false)
	_add_box("VillageGreen", Vector3(-34, 0.02, 91), Vector3(42, 0.12, 36), Color(0.25, 0.48, 0.27), false)
	_add_box("VillagePond", Vector3(-34, 0.12, 91), Vector3(18, 0.16, 11), Color(0.10, 0.43, 0.56), false)
	_add_box("TownSquare", Vector3(0, 0.02, 47), Vector3(24, 0.12, 13), Color(0.65, 0.61, 0.52), false)
	_add_box("MarketHall", Vector3(0, 0.8, 47), Vector3(9, 1.5, 5), Color(0.55, 0.29, 0.20), false)
	_add_box("MarketRoof", Vector3(0, 1.75, 47), Vector3(10, 0.45, 5.8), Color(0.28, 0.20, 0.16), false)
	var homes := [
		["YourHouse", Vector3(-18, 0, 44), Color(0.82, 0.64, 0.43), Color(0.42, 0.22, 0.18)],
		["OakHouse", Vector3(18, 0, 44), Color(0.82, 0.78, 0.65), Color(0.25, 0.34, 0.43)],
		["BlueHouse", Vector3(-39, 0, 77), Color(0.55, 0.72, 0.81), Color(0.20, 0.30, 0.42)],
		["BrickHouse", Vector3(39, 0, 77), Color(0.72, 0.43, 0.34), Color(0.38, 0.21, 0.19)],
		["RanchHouse", Vector3(-30, 0, 99), Color(0.80, 0.71, 0.50), Color(0.48, 0.38, 0.23)],
		["ModernHouse", Vector3(31, 0, 99), Color(0.62, 0.70, 0.72), Color(0.20, 0.29, 0.34)],
		["GardenCottage", Vector3(-80, 0, 35), Color(0.81, 0.75, 0.61), Color(0.55, 0.30, 0.22)],
		["LakeHouse", Vector3(80, 0, 35), Color(0.62, 0.73, 0.77), Color(0.26, 0.40, 0.48)],
		["SunnyHouse", Vector3(-80, 0, 67), Color(0.84, 0.73, 0.42), Color(0.46, 0.29, 0.20)],
		["Townhouse", Vector3(80, 0, 67), Color(0.72, 0.67, 0.63), Color(0.31, 0.34, 0.39)],
		["FarmHouse", Vector3(-80, 0, 99), Color(0.74, 0.66, 0.50), Color(0.38, 0.29, 0.23)],
		["GlassHouse", Vector3(80, 0, 99), Color(0.68, 0.78, 0.77), Color(0.29, 0.39, 0.42)]
	]
	for home in homes:
		_build_house(home[0], home[1], home[2], home[3])
	_build_dojo(Vector3(0, 0, 66))
	for tree_z in [8.0, 52.0, 112.0, 132.0]:
		for tree_x in [-104.0, -72.0, -40.0, 40.0, 72.0, 104.0]:
			_add_tree(Vector3(tree_x, 0, tree_z))
	for park_x in [-55.0, -13.0]:
		_add_tree(Vector3(park_x, 0, 83))
		_add_tree(Vector3(park_x, 0, 104))
	_build_street_furniture()
	_build_neighborhood_details()
	_build_landscape_details()
	_build_parked_vehicles()
	_create_villager("Maya", Vector3(-12, 0, 32), Color(0.74, 0.45, 0.58), 3.0, 0.0)
	_create_villager("CoachRivera", Vector3(8, 0, 48), Color(0.88, 0.89, 0.91), 2.4, 1.0)
	_create_villager("DojoCoach", Vector3(-5.0, 0, 68.6), Color(0.88, 0.89, 0.91), 0.35, 1.7)
	_create_villager("Leo", Vector3(38, 0, 48), Color(0.85, 0.68, 0.25), 3.0, 2.0)
	_create_villager("Sam", Vector3(-42, 0, 83), Color(0.32, 0.60, 0.55), 3.2, 3.0)
	_create_villager("Jordan", Vector3(10, 0, 83), Color(0.62, 0.50, 0.78), 3.0, 4.0)
	_create_villager("MrPark", Vector3(53, 0, 83), Color(0.35, 0.48, 0.68), 2.8, 5.0)
	dojo_opponent = null


func _build_house(house_name: String, center: Vector3, wall_color: Color, roof_color: Color) -> void:
	var root := Node3D.new()
	root.name = house_name
	root.position = center
	root.rotation.y = PI
	add_child(root)
	_house_box(root, "Floor", Vector3(0, 0.1, 0), Vector3(10, 0.35, 10), Color(0.48, 0.39, 0.29))
	_house_box(root, "BackWall", Vector3(0, 2.7, -4.85), Vector3(10, 5.2, 0.3), wall_color)
	_house_box(root, "LeftWall", Vector3(-4.85, 2.7, 0), Vector3(0.3, 5.2, 10), wall_color)
	_house_box(root, "RightWall", Vector3(4.85, 2.7, 0), Vector3(0.3, 5.2, 10), wall_color)
	_house_box(root, "FrontLeftWall", Vector3(-3.65, 2.7, 4.85), Vector3(2.4, 5.2, 0.3), wall_color)
	_house_box(root, "FrontRightWall", Vector3(3.65, 2.7, 4.85), Vector3(2.4, 5.2, 0.3), wall_color)
	var roof_root := StaticBody3D.new()
	roof_root.name = "Roof"
	root.add_child(roof_root)
	_roof_panel(roof_root, "LeftRoofSlope", Vector3(-2.72, 6.08, 0), Vector3(6.2, 0.28, 11.2), 0.32, roof_color)
	_roof_panel(roof_root, "RightRoofSlope", Vector3(2.72, 6.08, 0), Vector3(6.2, 0.28, 11.2), -0.32, roof_color)
	_house_box(root, "FrontGableTrim", Vector3(0, 5.75, 5.03), Vector3(10.4, 0.18, 0.18), roof_color, false)
	_house_box(root, "BackGableTrim", Vector3(0, 5.75, -5.03), Vector3(10.4, 0.18, 0.18), roof_color, false)
	_house_box(root, "Door", Vector3(0, 1.45, 4.88), Vector3(2.2, 2.9, 0.12), Color(0.28, 0.16, 0.09), false)
	_house_box(root, "WindowLeft", Vector3(-3.1, 3.0, 5.02), Vector3(1.1, 1.2, 0.06), Color(0.22, 0.62, 0.77), false)
	_house_box(root, "WindowRight", Vector3(3.1, 3.0, 5.02), Vector3(1.1, 1.2, 0.06), Color(0.22, 0.62, 0.77), false)
	for window_x in [-3.1, 3.1]:
		_house_box(root, "WindowFrameLeft", Vector3(window_x - 0.61, 3.0, 5.08), Vector3(0.08, 1.38, 0.08), Color(0.91, 0.88, 0.77), false)
		_house_box(root, "WindowFrameRight", Vector3(window_x + 0.61, 3.0, 5.08), Vector3(0.08, 1.38, 0.08), Color(0.91, 0.88, 0.77), false)
		_house_box(root, "WindowFrameTop", Vector3(window_x, 3.67, 5.08), Vector3(1.3, 0.08, 0.08), Color(0.91, 0.88, 0.77), false)
		_house_box(root, "WindowFrameBottom", Vector3(window_x, 2.33, 5.08), Vector3(1.3, 0.08, 0.08), Color(0.91, 0.88, 0.77), false)
		_house_box(root, "WindowMullionVertical", Vector3(window_x, 3.0, 5.14), Vector3(0.07, 1.2, 0.06), Color(0.91, 0.88, 0.77), false)
		_house_box(root, "WindowMullionHorizontal", Vector3(window_x, 3.0, 5.14), Vector3(1.15, 0.07, 0.06), Color(0.91, 0.88, 0.77), false)
	for post_x in [-2.0, 2.0]:
		_house_box(root, "PorchPost", Vector3(post_x, 1.55, 5.9), Vector3(0.18, 3.1, 0.18), Color(0.9, 0.86, 0.73))
	_house_box(root, "PorchCanopy", Vector3(0, 3.2, 5.9), Vector3(5.0, 0.22, 2.0), roof_color)
	_house_box(root, "DoorFrameLeft", Vector3(-1.18, 1.5, 5.08), Vector3(0.12, 3.12, 0.12), Color(0.92, 0.87, 0.73), false)
	_house_box(root, "DoorFrameRight", Vector3(1.18, 1.5, 5.08), Vector3(0.12, 3.12, 0.12), Color(0.92, 0.87, 0.73), false)
	_house_box(root, "DoorFrameTop", Vector3(0, 3.0, 5.08), Vector3(2.48, 0.16, 0.12), Color(0.92, 0.87, 0.73), false)
	_house_box(root, "DoorHandle", Vector3(0.72, 1.45, 5.0), Vector3(0.08, 0.08, 0.08), Color(0.82, 0.65, 0.24), false)
	_house_box(root, "InteriorRug", Vector3(0, 0.31, -0.6), Vector3(4.2, 0.05, 3.2), Color(0.55, 0.22, 0.18), false)
	_house_box(root, "InteriorTable", Vector3(0, 0.85, -2.4), Vector3(2.2, 0.12, 1.1), Color(0.35, 0.22, 0.13), false)
	_house_box(root, "InteriorTableLegs", Vector3(0, 0.55, -2.4), Vector3(0.12, 0.65, 0.12), Color(0.25, 0.16, 0.1), false)
	_house_box(root, "LivingRoomSofaSeat", Vector3(-2.7, 0.62, -0.7), Vector3(2.5, 0.42, 1.0), Color(0.24, 0.34, 0.48), false)
	_house_box(root, "LivingRoomSofaBack", Vector3(-2.7, 1.2, -1.12), Vector3(2.5, 0.85, 0.22), Color(0.2, 0.29, 0.42), false)
	_house_box(root, "BedroomBedBase", Vector3(2.55, 0.5, -2.5), Vector3(3.2, 0.45, 2.0), Color(0.3, 0.2, 0.14), false)
	_house_box(root, "BedroomMattress", Vector3(2.55, 0.82, -2.5), Vector3(3.0, 0.22, 1.85), Color(0.82, 0.82, 0.76), false)
	_house_box(root, "BedroomHeadboard", Vector3(2.55, 1.25, -3.45), Vector3(3.2, 1.0, 0.18), Color(0.36, 0.23, 0.15), false)
	_house_box(root, "KitchenCounter", Vector3(-2.8, 0.85, 2.45), Vector3(3.2, 1.6, 0.9), Color(0.55, 0.56, 0.53), false)
	_house_box(root, "KitchenCounterTop", Vector3(-2.8, 1.7, 2.45), Vector3(3.3, 0.12, 1.0), Color(0.22, 0.24, 0.25), false)
	_house_box(root, "Bookcase", Vector3(4.0, 1.4, -1.4), Vector3(0.65, 2.6, 2.3), Color(0.35, 0.22, 0.13), false)
	_house_box(root, "FrontStep", Vector3(0, 0.15, 5.65), Vector3(3.4, 0.3, 1.5), Color(0.55, 0.55, 0.5))
	_house_box(root, "RoofTrim", Vector3(0, 5.12, 0), Vector3(11.2, 0.18, 11.2), roof_color, false)

func _roof_panel(parent: Node3D, panel_name: String, position: Vector3, dimensions: Vector3, angle: float, color: Color) -> void:
	var panel := MeshInstance3D.new()
	panel.name = panel_name
	var mesh := BoxMesh.new()
	mesh.size = dimensions
	panel.mesh = mesh
	panel.position = position
	panel.rotation.z = angle
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = 0.78
	panel.material_override = material
	parent.add_child(panel)

func _build_neighborhood_details() -> void:
	# Layered street surfaces, curbs, driveways and garden edges give the block depth.
	for z in range(-26, 35, 4):
		_add_box("RoadCenterDash", Vector3(30, 0.075, float(z)), Vector3(0.12, 0.025, 1.8), Color(0.91, 0.79, 0.38), false)
		_add_box("WestCurb", Vector3(25.7, 0.13, float(z)), Vector3(0.22, 0.18, 3.9), Color(0.72, 0.72, 0.67), false)
		_add_box("EastCurb", Vector3(34.3, 0.13, float(z)), Vector3(0.22, 0.18, 3.9), Color(0.72, 0.72, 0.67), false)
	for house_x in [18.0, 42.0]:
		_add_box("Driveway", Vector3(house_x, 0.035, 10.1), Vector3(5.2, 0.07, 5.2), Color(0.43, 0.45, 0.44), false)
		_add_box("FrontGardenBed", Vector3(house_x - 4.0, 0.16, 6.2), Vector3(1.8, 0.28, 3.8), Color(0.22, 0.28, 0.15), false)
		_add_box("GardenStoneEdge", Vector3(house_x - 4.0, 0.28, 6.2), Vector3(2.0, 0.12, 4.0), Color(0.56, 0.52, 0.43), false)
		for flower_index in range(5):
			var flower := MeshInstance3D.new()
			var flower_mesh := SphereMesh.new()
			flower_mesh.radius = 0.18
			flower_mesh.height = 0.28
			flower.mesh = flower_mesh
			flower.position = Vector3(house_x - 4.0 + sin(float(flower_index) * 1.3) * 0.5, 0.48, 4.9 + float(flower_index) * 0.62)
			var flower_material := StandardMaterial3D.new()
			flower_material.albedo_color = [Color(0.9, 0.35, 0.38), Color(0.96, 0.72, 0.22), Color(0.78, 0.56, 0.86)][flower_index % 3]
			flower.material_override = flower_material
			add_child(flower)
	# Extra canopy clusters and planted street edges, not flat billboard scenery.
	for tree_position in [Vector3(9, 0, -19), Vector3(51, 0, -19), Vector3(9, 0, 27), Vector3(51, 0, 27), Vector3(16, 0, -28), Vector3(44, 0, -28)]:
		_add_tree(tree_position)
	for z in [-20.0, -4.0, 12.0, 28.0]:
		_add_box("SidewalkExpansionJoint", Vector3(24.5, 0.125, z), Vector3(2.4, 0.015, 0.035), Color(0.43, 0.45, 0.42), false)
		_add_box("SidewalkExpansionJoint", Vector3(35.5, 0.125, z), Vector3(2.4, 0.015, 0.035), Color(0.43, 0.45, 0.42), false)

func _build_dojo(center: Vector3) -> void:
	var root := Node3D.new()
	root.name = "NeighborhoodDojo"
	root.position = center
	add_child(root)
	_house_box(root, "DojoFloor", Vector3(0, 0.1, 0), Vector3(16, 0.35, 12), Color(0.35, 0.32, 0.27))
	_house_box(root, "DojoBack", Vector3(0, 3, -5.85), Vector3(16, 5.8, 0.3), Color(0.76, 0.75, 0.68))
	_house_box(root, "DojoLeft", Vector3(-7.85, 3, 0), Vector3(0.3, 5.8, 12), Color(0.76, 0.75, 0.68))
	_house_box(root, "DojoRight", Vector3(7.85, 3, 0), Vector3(0.3, 5.8, 12), Color(0.76, 0.75, 0.68))
	_house_box(root, "DojoFrontLeft", Vector3(-5.2, 3, 5.85), Vector3(5.6, 5.8, 0.3), Color(0.76, 0.75, 0.68))
	_house_box(root, "DojoFrontRight", Vector3(5.2, 3, 5.85), Vector3(5.6, 5.8, 0.3), Color(0.76, 0.75, 0.68))
	var dojo_roof := StaticBody3D.new()
	dojo_roof.name = "DojoRoof"
	root.add_child(dojo_roof)
	_roof_panel(dojo_roof, "DojoRoofLeftSlope", Vector3(-4.1, 6.25, 0), Vector3(8.8, 0.32, 13.0), 0.24, Color(0.16, 0.19, 0.25))
	_roof_panel(dojo_roof, "DojoRoofRightSlope", Vector3(4.1, 6.25, 0), Vector3(8.8, 0.32, 13.0), -0.24, Color(0.16, 0.19, 0.25))
	_house_box(root, "DojoSign", Vector3(0, 5.2, 6.06), Vector3(7, 1.0, 0.12), Color(0.08, 0.16, 0.24), false)
	_house_box(root, "DojoSignInset", Vector3(0, 5.2, 6.14), Vector3(6.55, 0.72, 0.06), Color(0.82, 0.77, 0.61), false)
	_house_box(root, "DojoSignStripe", Vector3(0, 4.72, 6.13), Vector3(7.0, 0.08, 0.08), Color(0.16, 0.35, 0.68), false)
	for window_x in [-5.4, 5.4]:
		_house_box(root, "DojoSideWindow", Vector3(window_x, 3.6, -2.1), Vector3(0.08, 1.5, 2.2), Color(0.19, 0.45, 0.57), false)
		_house_box(root, "DojoWindowFrameTop", Vector3(window_x * 1.005, 4.38, -2.1), Vector3(0.12, 0.12, 2.4), Color(0.88, 0.85, 0.75), false)
		_house_box(root, "DojoWindowFrameBottom", Vector3(window_x * 1.005, 2.82, -2.1), Vector3(0.12, 0.12, 2.4), Color(0.88, 0.85, 0.75), false)
	_house_box(root, "DojoDoorJambLeft", Vector3(-1.62, 1.6, 5.9), Vector3(0.14, 3.2, 0.16), Color(0.2, 0.13, 0.08), false)
	_house_box(root, "DojoDoorJambRight", Vector3(1.62, 1.6, 5.9), Vector3(0.14, 3.2, 0.16), Color(0.2, 0.13, 0.08), false)
	# Two clearly marked, separate training surfaces: AI sparring and online open mat.
	_house_box(root, "OpenMatSurface", Vector3(2.35, 0.44, -0.5), Vector3(4.5, 0.10, 6.4), Color(0.12, 0.43, 0.39), false)
	for seam_x in range(-4, 5):
		_house_box(root, "MatTileSeam", Vector3(float(seam_x), 0.385, -0.5), Vector3(0.025, 0.012, 6.65), Color(0.61, 0.61, 0.55), false)
	for seam_z in range(-3, 4):
		_house_box(root, "MatTileSeam", Vector3(0, 0.386, float(seam_z) - 0.5), Vector3(9.4, 0.012, 0.025), Color(0.61, 0.61, 0.55), false)
	_house_box(root, "ReceptionDesk", Vector3(-5.6, 0.75, 3.2), Vector3(3.2, 1.4, 1.0), Color(0.34, 0.22, 0.13))
	_house_box(root, "LockerBank", Vector3(6.5, 1.45, -2.8), Vector3(1.5, 2.8, 5.2), Color(0.23, 0.31, 0.42))
	_house_box(root, "Bench", Vector3(5.1, 0.55, 3.4), Vector3(3.4, 0.25, 0.75), Color(0.42, 0.27, 0.14))
	_house_box(root, "TrophyShelf", Vector3(0, 3.8, -5.55), Vector3(5.5, 0.2, 0.45), Color(0.3, 0.2, 0.12), false)
	_house_box(root, "TrophyGold", Vector3(-1.6, 4.25, -5.5), Vector3(0.35, 0.7, 0.35), Color(0.95, 0.69, 0.12), false)
	_house_box(root, "TrophySilver", Vector3(0, 4.15, -5.5), Vector3(0.35, 0.5, 0.35), Color(0.75, 0.8, 0.86), false)
	_house_box(root, "TrophyBronze", Vector3(1.6, 4.05, -5.5), Vector3(0.35, 0.3, 0.35), Color(0.65, 0.35, 0.15), false)
	_house_box(root, "WallPadLeft", Vector3(-7.62, 1.4, 0), Vector3(0.12, 2.2, 5.5), Color(0.12, 0.23, 0.48), false)
	_house_box(root, "WallPadRight", Vector3(7.62, 1.4, 0), Vector3(0.12, 2.2, 5.5), Color(0.12, 0.23, 0.48), false)
	# Clear visual landmarks make each gym activity easy to find from the spawn.
	_add_dojo_station_sign(root, "OPEN MAT · ONLINE", Vector3(2.35, 1.55, -0.5), Color(0.42, 1.0, 0.78))
	var friends_hint := Label3D.new()
	friends_hint.name = "OpenMatFriendsHint"
	friends_hint.text = "go against your friends"
	friends_hint.position = Vector3(2.35, 1.12, -0.5)
	friends_hint.font_size = 18
	friends_hint.pixel_size = 0.006
	friends_hint.outline_size = 4
	friends_hint.modulate = Color(0.86, 1.0, 0.94)
	friends_hint.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	friends_hint.no_depth_test = true
	root.add_child(friends_hint)
	_house_box(root, "CoachCornerMat", Vector3(-5.0, 0.22, 2.6), Vector3(3.8, 0.08, 3.0), Color(0.24, 0.38, 0.32), false)
	_house_box(root, "FighterStudioMat", Vector3(5.0, 0.22, 3.0), Vector3(3.0, 0.08, 2.4), Color(0.30, 0.28, 0.42), false)
	# Dumbbell racks and heavy bag are decorative, solidly placed 3D gym equipment.
	_house_box(root, "HeavyBag", Vector3(5.7, 2.1, -4.7), Vector3(0.9, 2.8, 0.9), Color(0.20, 0.10, 0.08), false)
	_house_box(root, "CoachDesk", Vector3(-6.3, 0.7, 2.7), Vector3(1.0, 1.3, 1.4), Color(0.32, 0.22, 0.14), false)

	_add_dojo_station_sign(root, "COACH", Vector3(-5.2, 2.0, 2.6), Color(0.32, 0.62, 0.42))
	_add_dojo_station_sign(root, "RECORDS", Vector3(0, 4.6, -5.1), Color(0.88, 0.68, 0.18))
	_add_dojo_station_sign(root, "LOCKERS", Vector3(5.0, 2.0, 3.0), Color(0.62, 0.48, 0.82))


func _add_dojo_station_sign(parent: Node3D, sign_text: String, sign_position: Vector3, sign_color: Color) -> void:
	var sign := Label3D.new()
	sign.text = sign_text
	sign.position = sign_position
	sign.font_size = 32
	sign.pixel_size = 0.008
	sign.outline_size = 7
	sign.modulate = sign_color
	sign.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	sign.no_depth_test = true
	parent.add_child(sign)


func _house_box(parent: Node3D, object_name: String, position: Vector3, size: Vector3, color: Color, solid := true) -> void:
	var root: Node3D = StaticBody3D.new() if solid else Node3D.new()
	root.name = object_name
	root.position = position
	parent.add_child(root)
	var mesh_instance := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh_instance.mesh = mesh
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	mesh_instance.material_override = material
	root.add_child(mesh_instance)
	if solid:
		var collision := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = size
		collision.shape = shape
		root.add_child(collision)

func _add_tree(position: Vector3) -> void:
	_add_box("TreeTrunk", position + Vector3(0, 1.2, 0), Vector3(0.7, 2.4, 0.7), Color(0.31, 0.2, 0.12))
	var crown := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = 2.0
	mesh.height = 4.0
	crown.mesh = mesh
	crown.position = position + Vector3(0, 3.4, 0)
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(0.13, 0.34, 0.16)
	material.roughness = 0.92
	crown.material_override = material
	# Three overlapping crowns create a fuller, irregular leafy silhouette.
	for cluster in [Vector3(-0.9, 0.1, 0.35), Vector3(0.85, -0.05, -0.3), Vector3(0.1, 0.75, 0.15)]:
		var leaf := MeshInstance3D.new()
		var leaf_mesh := SphereMesh.new()
		leaf_mesh.radius = 1.45
		leaf_mesh.height = 2.9
		leaf.mesh = leaf_mesh
		leaf.position = crown.position + cluster
		var leaf_material := StandardMaterial3D.new()
		leaf_material.albedo_color = Color(0.12, 0.31, 0.14) if cluster.y < 0.5 else Color(0.17, 0.39, 0.18)
		leaf_material.roughness = 0.96
		leaf.material_override = leaf_material
		add_child(leaf)
	# Solid trunk and canopy keep the village from feeling like a walk-through diorama.
	var canopy_body := StaticBody3D.new()
	canopy_body.name = "TreeCanopyCollision"
	canopy_body.position = crown.position
	add_child(canopy_body)
	var canopy_shape := CollisionShape3D.new()
	var canopy_sphere := SphereShape3D.new()
	canopy_sphere.radius = 1.35
	canopy_shape.shape = canopy_sphere
	canopy_shape.position.y = 0.2
	canopy_body.add_child(canopy_shape)
	add_child(crown)

func _add_character_collision(parent: Node3D) -> void:
	var body := StaticBody3D.new()
	body.name = "CharacterCollision"
	parent.add_child(body)
	var collision := CollisionShape3D.new()
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.38
	capsule.height = 1.8
	collision.shape = capsule
	collision.position.y = 0.9
	body.add_child(collision)

func _create_opponent_visual(parent: Node3D) -> void:
	var gi := StandardMaterial3D.new()
	gi.albedo_color = Color(0.18, 0.28, 0.58)
	_add_player_box(parent, "BlueGiBody", Vector3(0, 1.0, 0), Vector3(0.72, 0.78, 0.42), gi)
	_add_player_box(parent, "BlueGiLeftSleeve", Vector3(-0.46, 1.0, 0), Vector3(0.27, 0.66, 0.3), gi)
	_add_player_box(parent, "BlueGiRightSleeve", Vector3(0.46, 1.0, 0), Vector3(0.27, 0.66, 0.3), gi)
	_add_player_box(parent, "BlueGiLeftLeg", Vector3(-0.2, 0.38, 0), Vector3(0.3, 0.72, 0.34), gi)
	_add_player_box(parent, "BlueGiRightLeg", Vector3(0.2, 0.38, 0), Vector3(0.3, 0.72, 0.34), gi)
	var head := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = 0.22
	mesh.height = 0.44
	head.mesh = mesh
	head.position.y = 1.62
	var skin := StandardMaterial3D.new()
	skin.albedo_color = Color(0.7, 0.51, 0.38)
	head.material_override = skin
	parent.add_child(head)
	var belt := StandardMaterial3D.new()
	belt.albedo_color = Color(0.12, 0.25, 0.72)
	_add_player_box(parent, "BlueBelt", Vector3(0, 0.82, 0), Vector3(0.78, 0.12, 0.48), belt)

func _create_villager(npc_name: String, position: Vector3, gi_color: Color, patrol_range: float, phase: float) -> void:
	var npc := Node3D.new()
	npc.name = npc_name
	npc.position = position
	add_child(npc)
	_add_character_collision(npc)
	var gi := StandardMaterial3D.new()
	gi.albedo_color = gi_color
	gi.roughness = 0.9
	_add_player_box(npc, "GiJacket", Vector3(0, 1.0, 0), Vector3(0.68, 0.72, 0.4), gi)
	_add_player_box(npc, "LeftSleeve", Vector3(-0.43, 1.02, 0), Vector3(0.25, 0.62, 0.28), gi)
	_add_player_box(npc, "RightSleeve", Vector3(0.43, 1.02, 0), Vector3(0.25, 0.62, 0.28), gi)
	_add_player_box(npc, "LeftPants", Vector3(-0.18, 0.38, 0), Vector3(0.28, 0.7, 0.32), gi)
	_add_player_box(npc, "RightPants", Vector3(0.18, 0.38, 0), Vector3(0.28, 0.7, 0.32), gi)
	var head := MeshInstance3D.new()
	var head_mesh := SphereMesh.new()
	head_mesh.radius = 0.21
	head_mesh.height = 0.42
	head.mesh = head_mesh
	head.position.y = 1.58
	var skin := StandardMaterial3D.new()
	skin.albedo_color = Color(0.68, 0.49, 0.36)
	head.material_override = skin
	npc.add_child(head)
	var belt_color := Color(0.08, 0.08, 0.1) if npc_name != "Coach" else Color(0.12, 0.22, 0.68)
	var belt := StandardMaterial3D.new()
	belt.albedo_color = belt_color
	_add_player_box(npc, "Belt", Vector3(0, 0.78, 0), Vector3(0.72, 0.1, 0.43), belt)
	villagers.append({"node": npc, "origin": position, "range": patrol_range, "phase": phase})

func _build_street_furniture() -> void:
	# Benches, lights and a village notice board make the central street readable.
	for z in [-12.0, 2.0, 16.0]:
		_add_box("StreetLampPost", Vector3(22.8, 2.2, z), Vector3(0.18, 4.4, 0.18), Color(0.16, 0.18, 0.2))
		_add_box("StreetLampArm", Vector3(23.5, 4.25, z), Vector3(1.5, 0.14, 0.14), Color(0.16, 0.18, 0.2), false)
		_add_box("StreetLamp", Vector3(24.15, 4.1, z), Vector3(0.55, 0.22, 0.42), Color(0.98, 0.84, 0.52), false)
		_add_box("StreetLampPost", Vector3(37.2, 2.2, z), Vector3(0.18, 4.4, 0.18), Color(0.16, 0.18, 0.2))
		_add_box("StreetLampArm", Vector3(36.5, 4.25, z), Vector3(1.5, 0.14, 0.14), Color(0.16, 0.18, 0.2), false)
		_add_box("StreetLamp", Vector3(35.85, 4.1, z), Vector3(0.55, 0.22, 0.42), Color(0.98, 0.84, 0.52), false)
	_add_box("VillageNoticeBoard", Vector3(30, 1.4, 12), Vector3(3.2, 2.8, 0.3), Color(0.36, 0.22, 0.12))
	_add_box("NoticeBoardPaper", Vector3(30, 1.55, 11.82), Vector3(2.55, 1.7, 0.08), Color(0.91, 0.86, 0.7), false)
	_add_box("ParkBenchSeat", Vector3(14, 0.65, 8), Vector3(3.2, 0.25, 0.75), Color(0.38, 0.24, 0.13))
	_add_box("ParkBenchBack", Vector3(14, 1.25, 8.3), Vector3(3.2, 0.9, 0.18), Color(0.38, 0.24, 0.13))

func _toggle_village() -> void:
	# The village is the entire Explore scene; no obstacle-course switch.
	return


func _interact_with_building() -> void:
	if current_vehicle:
		_exit_vehicle()
		return
	if _try_enter_vehicle():
		return
	if inside_building:
		if nearby_building == "NeighborhoodDojo" and _interact_with_dojo_station():
			return
		var exit_x := 0.0 if nearby_building == "NeighborhoodDojo" else player.global_position.x
		var exit_z := 75.0 if nearby_building == "NeighborhoodDojo" else player.global_position.z - 7.0
		player.global_position = Vector3(exit_x, 1.2, exit_z)
		if current_building_root:
			var roof_name := "DojoRoof" if nearby_building == "NeighborhoodDojo" else "Roof"
			var roof := current_building_root.get_node_or_null(roof_name) as StaticBody3D
			if roof:
				roof.visible = true
				roof.collision_layer = 1
				roof.collision_mask = 1
		current_building_root = null
		inside_building = false
		course_label.text = "JIUJITSU VILLAGE  |  E ENTER / EXIT"
		return
	var options := [
		{"name": "YourHouse", "door": Vector3(-18, 0, 37), "inside": Vector3(-18, 0, 44)},
		{"name": "OakHouse", "door": Vector3(18, 0, 37), "inside": Vector3(18, 0, 44)},
		{"name": "BlueHouse", "door": Vector3(-39, 0, 70), "inside": Vector3(-39, 0, 77)},
		{"name": "BrickHouse", "door": Vector3(39, 0, 70), "inside": Vector3(39, 0, 77)},
		{"name": "RanchHouse", "door": Vector3(-30, 0, 92), "inside": Vector3(-30, 0, 99)},
		{"name": "ModernHouse", "door": Vector3(31, 0, 92), "inside": Vector3(31, 0, 99)},
		{"name": "GardenCottage", "door": Vector3(-80, 0, 28), "inside": Vector3(-80, 0, 35)},
		{"name": "LakeHouse", "door": Vector3(80, 0, 28), "inside": Vector3(80, 0, 35)},
		{"name": "SunnyHouse", "door": Vector3(-80, 0, 60), "inside": Vector3(-80, 0, 67)},
		{"name": "Townhouse", "door": Vector3(80, 0, 60), "inside": Vector3(80, 0, 67)},
		{"name": "FarmHouse", "door": Vector3(-80, 0, 92), "inside": Vector3(-80, 0, 99)},
		{"name": "GlassHouse", "door": Vector3(80, 0, 92), "inside": Vector3(80, 0, 99)},
		{"name": "NeighborhoodDojo", "door": Vector3(0, 0, 73), "inside": Vector3(0, 0, 66)}
	]
	for option in options:
		if Vector2(player.global_position.x, player.global_position.z).distance_to(Vector2(option.door.x, option.door.z)) < 3.2:
			nearby_building = option.name
			current_building_root = get_node_or_null(nearby_building) as Node3D
			if current_building_root:
				var roof_name := "DojoRoof" if nearby_building == "NeighborhoodDojo" else "Roof"
				var roof := current_building_root.get_node_or_null(roof_name) as StaticBody3D
				if roof:
					roof.visible = false
					roof.collision_layer = 0
					roof.collision_mask = 0
			player.global_position = option.inside + Vector3(0, 1.2, 2.8)
			inside_building = true
			course_label.text = option.name + "  |  E EXIT"
			return
	for villager in villagers:
		var npc: Node3D = villager.node
		if Vector2(player.global_position.x, player.global_position.z).distance_to(Vector2(npc.global_position.x, npc.global_position.z)) < 2.8:
			if npc.name == "CoachRivera":
				course_label.text = "COACH RIVERA: Welcome to the neighborhood dojo. Everyone in town trains here!"
			else:
				course_label.text = "STUDENT: Welcome to JiuJitsu Village! We love training and exploring together."
			return
	course_label.text = "Walk up to a house or the dojo door and press E."


func _interact_with_dojo_station() -> bool:
	var dojo := get_node_or_null("NeighborhoodDojo") as Node3D
	if dojo == null:
		return false
	var local_player := dojo.to_local(player.global_position)
	if dojo_sparring_active and dojo_opponent:
		var opponent_distance := Vector2(local_player.x - dojo_opponent.position.x, local_player.z - dojo_opponent.position.z).length()
		if opponent_distance < 2.8:
			dojo_sparring_exchange += 1
			dojo_spar_exchanges += 1
			if dojo_sparring_exchange >= 3:
				dojo_sparring_active = false
				dojo_opponent.queue_free()
				dojo_opponent = null
				course_label.text = "MAIN MAT  |  THREE-EXCHANGE ROUND COMPLETE · NO RATING AWARDED"
				_show_gym_notice("SPARRING ROUND COMPLETE", "Great work. You completed the three-exchange practice round. Training does not award global rating.")
			else:
				course_label.text = "MAIN MAT  |  EXCHANGE %d OF 3 · PRESS E NEAR YOUR PARTNER" % dojo_sparring_exchange
			return true
	var stations := [
		{"name": "OPEN MAT", "pos": Vector3(2.35, 0, -0.5), "radius": 3.1},
		{"name": "COACH CORNER", "pos": Vector3(-5.2, 0, 2.6), "radius": 2.5},
		{"name": "CHAMPIONSHIP WALL", "pos": Vector3(0, 0, -5.0), "radius": 2.4},
		{"name": "LOCKERS", "pos": Vector3(5.0, 0, 3.0), "radius": 2.5}
	]
	var selected_station: Dictionary = {}
	var selected_distance := INF
	for station in stations:
		var distance := Vector2(local_player.x, local_player.z).distance_to(Vector2(station.pos.x, station.pos.z))
		if distance <= station.radius and distance < selected_distance:
			selected_station = station
			selected_distance = distance
	if selected_station.is_empty():
		course_label.text = "DOJO  |  EXPLORE THE ROOM AND APPROACH A MARKED AREA"
		return false
	match selected_station.name:
		"OPEN MAT":
			_open_online_open_mat()
		"COACH CORNER":
			dojo_coach_lessons += 1
			var tips := ["COACH: Control your posture before advancing position.", "COACH: Keep your elbows close and protect your base.", "COACH: Breathe steadily. Position comes before submission."]
			course_label.text = tips[(dojo_coach_lessons - 1) % tips.size()]
			_show_gym_notice("COACH TIP", course_label.text)
		"CHAMPIONSHIP WALL":
			course_label.text = "GLOBAL RATING IS EARNED THROUGH ONLINE WINS AND FIRST-TIME BOSS VICTORIES."
			_show_gym_notice("FIGHTER RECORD", course_label.text)
		"LOCKERS":
			_open_gi_picker()
			course_label.text = "LOCKERS  |  CHOOSE YOUR GI COLOR"
	_save_progress()
	return true



func _open_online_open_mat() -> void:
	course_label.text = "OPEN MAT  |  CONNECTING TO ONLINE PLAY"
	if not OS.has_feature("web"):
		_show_gym_notice("OPEN MAT", "Open Online Play in the game menu to join a public room. The Godot 3D world is used inside online rooms too.")
		return
	var opened: Variant = JavaScriptBridge.eval("(()=>{const p=window.parent;if(p&&p!==window&&typeof p.openNetworkLobby==='function'){p.openNetworkLobby();return true;}return false;})()")
	if bool(opened):
		course_label.text = "OPEN MAT  |  ONLINE PLAY LOBBY OPENED"
	else:
		_show_gym_notice("OPEN MAT", "Open Online Play from the game menu, then enter a public room. This same Godot 3D world is used there.")


func _update_village_hud() -> void:
	if inside_building:
		return
	var here := Vector2(player.global_position.x, player.global_position.z)
	var doors := [Vector3(-18, 0, 37), Vector3(18, 0, 37), Vector3(-39, 0, 70), Vector3(39, 0, 70), Vector3(-30, 0, 92), Vector3(31, 0, 92), Vector3(-80, 0, 28), Vector3(80, 0, 28), Vector3(-80, 0, 60), Vector3(80, 0, 60), Vector3(-80, 0, 92), Vector3(80, 0, 92), Vector3(0, 0, 73)]
	var nearest_door := 999.0
	for door in doors:
		nearest_door = min(nearest_door, here.distance_to(Vector2(door.x, door.z)))
	if nearest_door < 3.5:
		course_label.text = "PRESS INTERACT TO ENTER A HOUSE OR THE NEIGHBORHOOD DOJO"
		return
	var nearest_npc := 999.0
	for villager in villagers:
		var npc: Node3D = villager.node
		nearest_npc = min(nearest_npc, here.distance_to(Vector2(npc.global_position.x, npc.global_position.z)))
	if nearest_npc < 3.0:
		course_label.text = "PRESS INTERACT TO TALK"
		return
	var nearest_car := 999.0
	for candidate in get_children():
		if candidate is CharacterBody3D and candidate.get_meta("driveable", false):
			nearest_car = min(nearest_car, here.distance_to(Vector2(candidate.global_position.x, candidate.global_position.z)))
	if nearest_car < 4.2:
		course_label.text = "PRESS INTERACT TO DRIVE"
		return
	if course_label.text.begins_with("PRESS "):
		course_label.text = "JIUJITSU VILLAGE  |  EXPLORE FREELY  |  TALK, ENTER HOUSES, DRIVE CARS"


func _create_player() -> void:
	player = CharacterBody3D.new()
	player.name = "Player"
	player.position = Vector3(0, 1.2, 66.0)
	add_child(player)

	var collision := CollisionShape3D.new()
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.38
	capsule.height = 1.8
	collision.shape = capsule
	collision.position.y = 0.9
	player.add_child(collision)

	var gi := StandardMaterial3D.new()
	gi.albedo_color = Color(0.92, 0.92, 0.88)
	gi.roughness = 0.88
	# Separate gi pieces create a readable third-person silhouette instead of a capsule.
	_add_player_box(player, "GiJacket", Vector3(0, 1.02, 0), Vector3(0.72, 0.78, 0.42), gi)
	_add_player_box(player, "GiLeftSleeve", Vector3(-0.48, 1.02, 0), Vector3(0.28, 0.66, 0.3), gi)
	_add_player_box(player, "GiRightSleeve", Vector3(0.48, 1.02, 0), Vector3(0.28, 0.66, 0.3), gi)
	_add_player_box(player, "GiLeftPants", Vector3(-0.2, 0.38, 0), Vector3(0.3, 0.72, 0.34), gi)
	_add_player_box(player, "GiRightPants", Vector3(0.2, 0.38, 0), Vector3(0.3, 0.72, 0.34), gi)
	# Raised gi lapels, stitched collar and tied belt ends make the player read as a grappler.
	_add_player_box(player, "GiLeftLapels", Vector3(-0.19, 1.18, -0.225), Vector3(0.18, 0.62, 0.055), gi)
	_add_player_box(player, "GiRightLapels", Vector3(0.19, 1.18, -0.225), Vector3(0.18, 0.62, 0.055), gi)
	_add_player_box(player, "GiCollar", Vector3(0, 1.39, -0.18), Vector3(0.48, 0.13, 0.12), gi)
	var head := MeshInstance3D.new()
	var head_mesh := SphereMesh.new()
	head_mesh.radius = 0.22
	head_mesh.height = 0.44
	head.mesh = head_mesh
	head.position = Vector3(0, 1.62, 0)
	var skin := StandardMaterial3D.new()
	skin.albedo_color = Color(0.72, 0.53, 0.39)
	head.material_override = skin
	player.add_child(head)

	var belt := MeshInstance3D.new()
	var belt_mesh := BoxMesh.new()
	belt_mesh.size = Vector3(0.78, 0.11, 0.48)
	belt.mesh = belt_mesh
	belt.position.y = 0.82
	var belt_mat := StandardMaterial3D.new()
	belt_mat.albedo_color = Color(0.08, 0.09, 0.12)
	belt.material_override = belt_mat
	player.add_child(belt)
	_add_player_box(player, "BeltKnot", Vector3(0, 0.83, -0.27), Vector3(0.2, 0.16, 0.12), belt_mat)
	_add_player_box(player, "BeltTailLeft", Vector3(-0.2, 0.72, -0.28), Vector3(0.13, 0.42, 0.1), belt_mat)
	_add_player_box(player, "BeltTailRight", Vector3(0.2, 0.72, -0.28), Vector3(0.13, 0.32, 0.1), belt_mat)
	var foot_mat := StandardMaterial3D.new()
	foot_mat.albedo_color = Color(0.16, 0.17, 0.18)
	_add_player_box(player, "LeftFoot", Vector3(-0.2, 0.08, -0.12), Vector3(0.34, 0.16, 0.5), foot_mat)
	_add_player_box(player, "RightFoot", Vector3(0.2, 0.08, -0.12), Vector3(0.34, 0.16, 0.5), foot_mat)

	camera_pivot = Node3D.new()
	camera_pivot.position = player.position + Vector3(0, 1.5, 0)
	add_child(camera_pivot)
	camera = Camera3D.new()
	camera.position = Vector3(0.0, 2.4, 3.2)
	camera_pivot.add_child(camera)
	# Aim only after the camera is parented so its global transform is correct
	# in both the native game and the exported Web build.
	camera.look_at(camera_pivot.to_global(Vector3(0.0, 0.8, -1.8)), Vector3.UP)
	camera.near = 0.05
	camera.far = 1200.0
	camera.make_current()

func _add_player_box(parent: Node3D, object_name: String, position: Vector3, size: Vector3, material: Material) -> void:
	var piece := MeshInstance3D.new()
	piece.name = object_name
	var mesh := BoxMesh.new()
	mesh.size = size
	piece.mesh = mesh
	piece.position = position
	piece.material_override = material
	parent.add_child(piece)

func _create_hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	course_label = Label.new()
	course_label.position = Vector2(22, 18)
	course_label.add_theme_font_size_override("font_size", 22)
	course_label.add_theme_color_override("font_color", Color.WHITE)
	course_label.text = "NEIGHBORHOOD DOJO  |  EXPLORE, TALK, AND CUSTOMIZE YOUR FIGHTER"
	layer.add_child(course_label)
	_create_gym_popup(layer)
	explorer_map = ExplorerMap.new()
	explorer_map.name = "ExplorationMap"
	explorer_map.position = Vector2(-210, 18)
	explorer_map.size = Vector2(190, 190)
	explorer_map.anchor_left = 1.0
	explorer_map.anchor_right = 1.0
	explorer_map.player_ref = player
	explorer_map.explored = explored_cells
	layer.add_child(explorer_map)
	if DisplayServer.is_touchscreen_available() or OS.has_feature("web"):
		_create_touch_controls(layer)

func _create_gym_popup(layer: CanvasLayer) -> void:
	gym_popup = PanelContainer.new()
	gym_popup.name = "GymPopup"
	gym_popup.anchor_left = 0.5
	gym_popup.anchor_right = 0.5
	gym_popup.anchor_top = 0.5
	gym_popup.anchor_bottom = 0.5
	var viewport_size: Vector2 = get_viewport().get_visible_rect().size
	var popup_width := minf(760.0, viewport_size.x - 24.0)
	var popup_height := minf(440.0, viewport_size.y - 24.0)
	gym_popup.offset_left = -popup_width * 0.5
	gym_popup.offset_right = popup_width * 0.5
	gym_popup.offset_top = -popup_height * 0.5
	gym_popup.offset_bottom = popup_height * 0.5
	gym_popup.visible = false
	gym_popup.mouse_filter = Control.MOUSE_FILTER_STOP
	gym_popup.z_index = 30
	var panel_style := StyleBoxFlat.new()
	panel_style.bg_color = Color(0.025, 0.055, 0.11, 0.98)
	panel_style.border_color = Color(0.12, 0.72, 1.0, 1.0)
	panel_style.set_border_width_all(5)
	panel_style.set_corner_radius_all(18)
	panel_style.content_margin_left = 30
	panel_style.content_margin_right = 30
	panel_style.content_margin_top = 26
	panel_style.content_margin_bottom = 26
	gym_popup.add_theme_stylebox_override("panel", panel_style)
	layer.add_child(gym_popup)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 14)
	gym_popup.add_child(column)
	gym_popup_title = Label.new()
	gym_popup_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	gym_popup_title.add_theme_font_size_override("font_size", 38)
	gym_popup_title.add_theme_color_override("font_color", Color(1.0, 0.82, 0.18))
	column.add_child(gym_popup_title)
	gym_popup_body = Label.new()
	gym_popup_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	gym_popup_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	gym_popup_body.add_theme_font_size_override("font_size", 24)
	gym_popup_body.add_theme_color_override("font_color", Color.WHITE)
	column.add_child(gym_popup_body)
	var color_row := GridContainer.new()
	color_row.columns = 2
	color_row.add_theme_constant_override("h_separation", 12)
	color_row.add_theme_constant_override("v_separation", 10)
	color_row.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	column.add_child(color_row)
	var color_names := ["WHITE", "RED", "BLACK", "BLUE"]
	var color_values := [Color(0.92, 0.92, 0.88), Color(0.68, 0.18, 0.2), Color(0.12, 0.12, 0.14), Color(0.16, 0.28, 0.68)]
	for index in range(color_names.size()):
		var color_button := Button.new()
		color_button.name = "GiColor" + color_names[index].capitalize() + "Button"
		color_button.text = color_names[index]
		color_button.custom_minimum_size = Vector2(165, 68)
		color_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		color_button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		color_button.add_theme_font_size_override("font_size", 23)
		color_button.mouse_filter = Control.MOUSE_FILTER_STOP
		color_button.focus_mode = Control.FOCUS_ALL
		var button_style := StyleBoxFlat.new()
		button_style.bg_color = color_values[index]
		button_style.set_corner_radius_all(10)
		color_button.add_theme_stylebox_override("normal", button_style)
		color_button.add_theme_stylebox_override("hover", button_style)
		color_button.add_theme_color_override("font_color", Color.BLACK if index == 0 else Color.WHITE)
		color_button.pressed.connect(_select_gi_color.bind(index))
		color_row.add_child(color_button)
	var close_button := Button.new()
	close_button.name = "GiPickerCloseButton"
	close_button.text = "CLOSE"
	close_button.custom_minimum_size = Vector2(190, 60)
	close_button.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	close_button.add_theme_font_size_override("font_size", 21)
	close_button.mouse_filter = Control.MOUSE_FILTER_STOP
	close_button.focus_mode = Control.FOCUS_ALL
	close_button.pressed.connect(_close_gym_popup)
	column.add_child(close_button)

func _show_gym_notice(title_text: String, body_text: String) -> void:
	if gym_popup == null:
		return
	gym_popup_title.text = title_text
	gym_popup_body.text = body_text
	for child in gym_popup.get_child(0).get_children():
		if child is GridContainer:
			child.visible = false
	gym_popup.visible = true
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func _open_gi_picker() -> void:
	if gym_popup == null:
		return
	gym_popup_title.text = "CHOOSE YOUR GI COLOR"
	gym_popup_body.text = "Pick a color. Your choice is saved automatically."
	for child in gym_popup.get_child(0).get_children():
		if child is GridContainer:
			child.visible = true
	gym_popup.visible = true
	gym_popup.mouse_filter = Control.MOUSE_FILTER_STOP
	gym_popup.grab_focus()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func _select_gi_color(index: int) -> void:
	dojo_gi_style = clampi(index, 0, 3)
	_apply_saved_gi_style()
	_save_progress()
	var color_names := ["WHITE", "RED", "BLACK", "BLUE"]
	gym_popup_title.text = color_names[dojo_gi_style] + " GI SELECTED"
	gym_popup_body.text = "Your gi color has been applied and saved."
	for child in gym_popup.get_child(0).get_children():
		if child is GridContainer:
			child.visible = false
	gym_popup.visible = true
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func _close_gym_popup() -> void:
	if gym_popup:
		gym_popup.visible = false
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func _create_touch_controls(layer: CanvasLayer) -> void:
	var controls := Control.new()
	controls.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	controls.mouse_filter = Control.MOUSE_FILTER_PASS
	layer.add_child(controls)
	# Oversized mobile directional pad with comfortable spacing for thumbs.
	_make_touch_button(controls, "◀", "move_left", Vector2(0, -132), Vector2(132, 132), Vector2(0, 1))
	_make_touch_button(controls, "▶", "move_right", Vector2(264, -132), Vector2(132, 132), Vector2(0, 1))
	_make_touch_button(controls, "▲", "move_forward", Vector2(132, -264), Vector2(132, 132), Vector2(0, 1))
	_make_touch_button(controls, "▼", "move_back", Vector2(132, -132), Vector2(132, 132), Vector2(0, 1))
	_make_touch_button(controls, "JUMP", "jump", Vector2(-116, -112), Vector2(96, 76), Vector2(1, 1))
	var interact_button := Button.new()
	interact_button.text = "INTERACT"
	interact_button.position = Vector2(-150, -205)
	interact_button.size = Vector2(130, 78)
	interact_button.anchor_left = 1.0
	interact_button.anchor_right = 1.0
	interact_button.anchor_top = 1.0
	interact_button.anchor_bottom = 1.0
	interact_button.pressed.connect(_interact_with_building)
	controls.add_child(interact_button)

func _make_touch_button(parent: Control, caption: String, action_name: String, offset: Vector2, button_size: Vector2, anchor: Vector2) -> void:
	var button := Button.new()
	button.text = caption
	button.position = offset
	button.size = button_size
	button.anchor_left = anchor.x
	button.anchor_right = anchor.x
	button.anchor_top = anchor.y
	button.anchor_bottom = anchor.y
	button.add_theme_font_size_override("font_size", 30)
	button.modulate = Color(1, 1, 1, 0.82)
	parent.add_child(button)
	button.button_down.connect(func(): Input.action_press(action_name))
	button.button_up.connect(func(): Input.action_release(action_name))

func _update_hud() -> void:
	if not checkpoint_reached and player.global_position.z <= -3.5:
		checkpoint_reached = true
		checkpoint_saved = true
		_save_progress()
		course_label.text = "CHECKPOINT REACHED  |  KEEP GOING"
	elif player.global_position.z <= -34.0 and not course_complete:
		course_complete = true
		_save_progress()
		# Return to the discovered gym entrance after the obstacle approach.
		in_village = true
		player.global_position = Vector3(30, 1.2, -10)
		player.velocity = Vector3.ZERO
		camera_pivot.global_position = player.global_position + Vector3(0, 1.5, 0)
		course_label.text = "OBSTACLE APPROACH COMPLETE  |  RETURN TO THE DOJO ENTRANCE"

func _add_box(object_name: String, position: Vector3, size: Vector3, color: Color, solid := true) -> void:
	var root: Node3D = StaticBody3D.new() if solid else Node3D.new()
	root.name = object_name
	root.position = position
	add_child(root)
	var mesh_instance := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh_instance.mesh = mesh
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	mesh_instance.material_override = material
	root.add_child(mesh_instance)
	if solid:
		var collision := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = size
		collision.shape = shape
		root.add_child(collision)

func _add_stone(object_name: String, position: Vector3) -> void:
	var root := StaticBody3D.new()
	root.name = object_name
	root.position = position
	add_child(root)
	var mesh_instance := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = 1.05
	mesh.bottom_radius = 1.2
	mesh.height = 0.7
	mesh.radial_segments = 8
	mesh_instance.mesh = mesh
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(0.49, 0.52, 0.48)
	mesh_instance.material_override = material
	root.add_child(mesh_instance)
	var collision := CollisionShape3D.new()
	var shape := CylinderShape3D.new()
	shape.radius = 1.08
	shape.height = 0.7
	collision.shape = shape
	root.add_child(collision)

func _add_log(position: Vector3) -> void:
	var root := StaticBody3D.new()
	root.name = "JumpLog"
	root.position = position
	add_child(root)
	var mesh_instance := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.42
	mesh.bottom_radius = 0.42
	mesh.height = 5.2
	mesh.radial_segments = 12
	mesh_instance.mesh = mesh
	mesh_instance.rotation.z = PI / 2.0
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(0.34, 0.21, 0.12)
	mesh_instance.material_override = material
	root.add_child(mesh_instance)
	var collision := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3(5.2, 0.84, 0.84)
	collision.shape = shape
	root.add_child(collision)


func _build_landscape_details() -> void:
	# A layered park edge and distant terrain make the village feel like a place,
	# not a collection of isolated test props.
	_add_box("ParkLawn", Vector3(7, -0.04, 5), Vector3(22, 0.12, 34), Color(0.29, 0.49, 0.25), false)
	_add_box("ParkPath", Vector3(7, 0.045, 5), Vector3(2.8, 0.09, 31), Color(0.66, 0.62, 0.52), false)
	for z in [-8.0, 0.0, 8.0, 16.0]:
		_add_box("ParkPathPaver", Vector3(7, 0.105, z), Vector3(2.5, 0.025, 0.12), Color(0.48, 0.47, 0.42), false)
	# Low planting beds, individual shrubs and boulders add depth at ground level.
	for bed_x in [1.0, 13.0]:
		_add_box("ParkPlantingBed", Vector3(bed_x, 0.18, 4), Vector3(2.0, 0.32, 22), Color(0.18, 0.27, 0.14), false)
		for shrub_index in range(7):
			var shrub := MeshInstance3D.new()
			var shrub_mesh := SphereMesh.new()
			shrub_mesh.radius = 0.62
			shrub_mesh.height = 0.9
			shrub.mesh = shrub_mesh
			shrub.position = Vector3(bed_x, 0.72, -5.0 + float(shrub_index) * 3.0)
			var shrub_mat := StandardMaterial3D.new()
			shrub_mat.albedo_color = [Color(0.16, 0.31, 0.16), Color(0.22, 0.38, 0.19), Color(0.28, 0.39, 0.2)][shrub_index % 3]
			shrub_mat.roughness = 1.0
			shrub.material_override = shrub_mat
			add_child(shrub)
	for rock_pos in [Vector3(3, 0.2, -13), Vector3(11, 0.18, -17), Vector3(14, 0.15, 21), Vector3(2, 0.18, 23)]:
		var rock := MeshInstance3D.new()
		var rock_mesh := SphereMesh.new()
		rock_mesh.radius = 0.7
		rock_mesh.height = 0.8
		rock.mesh = rock_mesh
		rock.position = rock_pos
		rock.scale = Vector3(1.25, 0.62, 0.9)
		var rock_mat := StandardMaterial3D.new()
		rock_mat.albedo_color = Color(0.38, 0.4, 0.37)
		rock_mat.roughness = 1.0
		rock.material_override = rock_mat
		add_child(rock)
	# Real, gently sloped terrain with collision: players can walk up and cars can drive over it.
	_build_climbable_hill("NorthwestClimbableHill", Vector3(-65, 0, -20), 22.0, 4.0, Color(0.25, 0.39, 0.25))
	_build_climbable_hill("NortheastClimbableHill", Vector3(65, 0, -20), 22.0, 4.0, Color(0.31, 0.43, 0.28))
	_build_climbable_hill("SouthLookoutHill", Vector3(0, 0, 115), 22.0, 4.0, Color(0.29, 0.42, 0.27))


func _build_climbable_hill(hill_name: String, center: Vector3, radius: float, height: float, color: Color) -> void:
	# Use one matching ellipsoid for both the visible hill and its solid surface.
	# This avoids one-sided/incorrect triangle-mesh collision that can block
	# approaches or leave the visual slope different from the physical slope.
	var hill_body := StaticBody3D.new()
	hill_body.name = hill_name
	hill_body.position = center
	hill_body.collision_layer = 1
	hill_body.collision_mask = 1
	add_child(hill_body)

	var hill_mesh := SphereMesh.new()
	hill_mesh.radius = 1.0
	hill_mesh.height = 2.0
	hill_mesh.radial_segments = 64
	hill_mesh.rings = 32

	var hill_visual := MeshInstance3D.new()
	hill_visual.name = "TerrainSurface"
	hill_visual.mesh = hill_mesh
	hill_visual.scale = Vector3(radius, height, radius)
	var hill_material := StandardMaterial3D.new()
	hill_material.albedo_color = color
	hill_material.roughness = 1.0
	hill_visual.material_override = hill_material
	hill_body.add_child(hill_visual)

	var hill_collision := CollisionShape3D.new()
	hill_collision.name = "TerrainCollision"
	var hill_shape := SphereShape3D.new()
	hill_shape.radius = 1.0
	hill_collision.shape = hill_shape
	hill_collision.scale = Vector3(radius, height, radius)
	hill_body.add_child(hill_collision)

func _build_parked_vehicles() -> void:
	# Full 3D parked vehicles with separate body, windows, bumpers, lights and wheels.
	_build_parked_car("BlueHatchback", Vector3(20.8, 0.08, 11.0), Color(0.12, 0.31, 0.62), 0.0)
	_build_parked_car("WhiteSUV", Vector3(39.2, 0.08, 11.0), Color(0.78, 0.8, 0.78), PI)


func _try_enter_vehicle() -> bool:
	var nearest_car: CharacterBody3D
	var nearest_distance := 3.8
	for candidate in get_children():
		if candidate is CharacterBody3D and candidate.get_meta("driveable", false):
			var distance := player.global_position.distance_to(candidate.global_position)
			if distance < nearest_distance:
				nearest_distance = distance
				nearest_car = candidate
	if nearest_car:
		current_vehicle = nearest_car
		vehicle_speed = 0.0
		player.visible = false
		player.collision_layer = 0
		player.collision_mask = 0
		course_label.text = "DRIVING " + nearest_car.name + "  |  W ACCELERATE  S REVERSE  A/D STEER  E EXIT"
		return true
	return false

func _exit_vehicle() -> void:
	if current_vehicle == null:
		return
	player.global_position = current_vehicle.global_position + current_vehicle.global_basis.x * 2.3 + Vector3(0, 0.2, 0)
	player.velocity = Vector3.ZERO
	player.visible = true
	player.collision_layer = 1
	player.collision_mask = 1
	camera_pivot.global_position = player.global_position + Vector3(0, 1.5, 0)
	current_vehicle = null
	vehicle_speed = 0.0
	course_label.text = "JIU-JITSU VILLAGE  |  EXPLORE FREELY"

func _update_vehicle_drive(delta: float) -> void:
	var car := current_vehicle
	if car == null:
		return
	# The mobile D-pad and keyboard feed one shared directional input for
	# walking and driving: up/down throttle, left/right steering.
	var controls := _get_directional_controls()
	var throttle := controls.y
	var steering := controls.x
	var target_speed := throttle * 17.0
	vehicle_speed = move_toward(vehicle_speed, target_speed, (12.0 if abs(throttle) > 0.01 else 7.0) * delta)
	# Allow the car to pivot while stopped, so holding left/right always
	# changes its heading. At speed, retain gentler speed-scaled steering.
	if abs(steering) > 0.01:
		var steering_response := 1.0 if abs(vehicle_speed) <= 0.35 else clampf(abs(vehicle_speed) / 8.0, 0.35, 1.0)
		var travel_direction := -1.0 if vehicle_speed < -0.35 else 1.0
		car.rotation.y -= steering * delta * 1.45 * steering_response * travel_direction
	car.velocity.x = -car.global_basis.z.x * vehicle_speed
	car.velocity.z = -car.global_basis.z.z * vehicle_speed
	car.velocity.y -= 22.0 * delta
	car.move_and_slide()
	for index in range(car.get_slide_collision_count()):
		var impact := car.get_slide_collision(index)
		var obstacle := impact.get_collider() as Node3D
		if obstacle and (obstacle.name.contains("Wall") or obstacle.name.contains("Door")):
			obstacle.visible = false
			var obstacle_shape := obstacle.get_node_or_null("CollisionShape3D") as CollisionShape3D
			if obstacle_shape:
				obstacle_shape.set_deferred("disabled", true)
			vehicle_crash_count += 1
			vehicle_speed *= -0.18
			course_label.text = "CRASH! HOUSE DAMAGE %d  |  KEEP EXPLORING" % vehicle_crash_count
	player.global_position = car.global_position
	camera_pivot.global_position = camera_pivot.global_position.lerp(car.global_position + Vector3(0, 1.7, 0), 1.0 - exp(-7.0 * delta))
	camera_pivot.rotation.y = car.rotation.y
	_update_exploration_map()

func _build_parked_car(car_name: String, position: Vector3, paint: Color, heading: float) -> void:
	var car := CharacterBody3D.new()
	car.name = car_name
	car.position = position
	car.rotation.y = heading
	add_child(car)
	var paint_mat := StandardMaterial3D.new()
	paint_mat.albedo_color = paint
	paint_mat.metallic = 0.28
	paint_mat.roughness = 0.32
	var glass_mat := StandardMaterial3D.new()
	glass_mat.albedo_color = Color(0.08, 0.16, 0.2)
	glass_mat.metallic = 0.18
	glass_mat.roughness = 0.16
	var trim_mat := StandardMaterial3D.new()
	trim_mat.albedo_color = Color(0.12, 0.13, 0.14)
	var body := MeshInstance3D.new()
	var body_mesh := BoxMesh.new()
	body_mesh.size = Vector3(2.0, 0.72, 4.0)
	body.mesh = body_mesh
	body.position.y = 0.78
	body.material_override = paint_mat
	car.add_child(body)
	var cabin := MeshInstance3D.new()
	var cabin_mesh := BoxMesh.new()
	cabin_mesh.size = Vector3(1.68, 0.82, 2.05)
	cabin.mesh = cabin_mesh
	cabin.position = Vector3(0, 1.48, -0.22)
	cabin.material_override = glass_mat
	car.add_child(cabin)
	for z in [-1.94, 1.94]:
		var bumper := MeshInstance3D.new()
		var bumper_mesh := BoxMesh.new()
		bumper_mesh.size = Vector3(1.92, 0.18, 0.16)
		bumper.mesh = bumper_mesh
		bumper.position = Vector3(0, 0.58, z)
		bumper.material_override = trim_mat
		car.add_child(bumper)
	for x in [-1.015, 1.015]:
		for z in [-1.32, 1.32]:
			var wheel := MeshInstance3D.new()
			var wheel_mesh := CylinderMesh.new()
			wheel_mesh.top_radius = 0.39
			wheel_mesh.bottom_radius = 0.39
			wheel_mesh.height = 0.22
			wheel_mesh.radial_segments = 20
			wheel.mesh = wheel_mesh
			wheel.rotation.z = PI / 2.0
			wheel.position = Vector3(x, 0.42, z)
			wheel.material_override = trim_mat
			car.add_child(wheel)
			var hub := MeshInstance3D.new()
			var hub_mesh := CylinderMesh.new()
			hub_mesh.top_radius = 0.19
			hub_mesh.bottom_radius = 0.19
			hub_mesh.height = 0.235
			hub_mesh.radial_segments = 16
			hub.mesh = hub_mesh
			hub.rotation.z = PI / 2.0
			hub.position = Vector3(x * 1.015, 0.42, z)
			var hub_mat := StandardMaterial3D.new()
			hub_mat.albedo_color = Color(0.62, 0.65, 0.67)
			hub.material_override = hub_mat
			car.add_child(hub)
	for x in [-0.68, 0.68]:
		var headlight := MeshInstance3D.new()
		var light_mesh := BoxMesh.new()
		light_mesh.size = Vector3(0.42, 0.2, 0.06)
		headlight.mesh = light_mesh
		headlight.position = Vector3(x, 0.88, -2.02)
		var light_mat := StandardMaterial3D.new()
		light_mat.albedo_color = Color(0.95, 0.9, 0.68)
		headlight.material_override = light_mat
		car.add_child(headlight)
	var collision := CollisionShape3D.new()
	var collision_shape := BoxShape3D.new()
	collision_shape.size = Vector3(2.2, 1.8, 4.3)
	collision.shape = collision_shape
	collision.position.y = 0.9
	car.add_child(collision)
	car.set_meta("driveable", true)
