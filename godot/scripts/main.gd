extends Node3D

const MOVE_SPEED := 6.0
const JUMP_VELOCITY := 7.8
const MOUSE_SENSITIVITY := 0.0025

var player: CharacterBody3D
var camera_pivot: Node3D
var camera: Camera3D
var course_label: Label
var checkpoint_reached := false
var course_complete := false

func _ready() -> void:
	_setup_input()
	_build_environment()
	_build_course()
	_create_player()
	_create_hud()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		camera_pivot.rotate_y(-event.relative.x * MOUSE_SENSITIVITY)
	if event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif event is InputEventMouseButton and event.pressed and Input.mouse_mode == Input.MOUSE_MODE_VISIBLE:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _physics_process(delta: float) -> void:
	if player == null or course_complete:
		return
	if not player.is_on_floor():
		player.velocity.y -= 22.0 * delta
	elif Input.is_action_just_pressed("jump"):
		player.velocity.y = JUMP_VELOCITY

	var input_2d := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	var forward := -camera_pivot.global_basis.z
	var right := camera_pivot.global_basis.x
	var direction := (right * input_2d.x + forward * -input_2d.y).normalized()
	if direction.length() > 0.01:
		player.velocity.x = direction.x * MOVE_SPEED
		player.velocity.z = direction.z * MOVE_SPEED
		player.rotation.y = lerp_angle(player.rotation.y, atan2(-direction.x, -direction.z), delta * 10.0)
	else:
		player.velocity.x = move_toward(player.velocity.x, 0.0, MOVE_SPEED * 5.0 * delta)
		player.velocity.z = move_toward(player.velocity.z, 0.0, MOVE_SPEED * 5.0 * delta)

	player.move_and_slide()
	camera_pivot.global_position = camera_pivot.global_position.lerp(player.global_position + Vector3(0, 1.5, 0), 1.0 - exp(-8.0 * delta))
	_update_hud()

	if player.global_position.y < -3.0:
		player.global_position = Vector3(0, 1.2, 3.0) if not checkpoint_reached else Vector3(0, 1.2, 2.0)
		player.velocity = Vector3.ZERO
		course_label.text = "You fell! Back to the last checkpoint."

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
	_add_box("CreekBed", Vector3(0, -0.65, -13), Vector3(17, 0.2, 20), Color(0.18, 0.30, 0.28))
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

func _create_player() -> void:
	player = CharacterBody3D.new()
	player.name = "Player"
	player.position = Vector3(0, 1.2, 3.0)
	add_child(player)

	var collision := CollisionShape3D.new()
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.38
	capsule.height = 1.8
	collision.shape = capsule
	collision.position.y = 0.9
	player.add_child(collision)

	var body := MeshInstance3D.new()
	var body_mesh := CapsuleMesh.new()
	body_mesh.radius = 0.38
	body_mesh.height = 1.8
	body.mesh = body_mesh
	body.position.y = 0.9
	var gi := StandardMaterial3D.new()
	gi.albedo_color = Color(0.92, 0.92, 0.88)
	body.material_override = gi
	player.add_child(body)

	var belt := MeshInstance3D.new()
	var belt_mesh := BoxMesh.new()
	belt_mesh.size = Vector3(0.78, 0.11, 0.48)
	belt.mesh = belt_mesh
	belt.position.y = 0.82
	var belt_mat := StandardMaterial3D.new()
	belt_mat.albedo_color = Color(0.08, 0.09, 0.12)
	belt.material_override = belt_mat
	player.add_child(belt)

	camera_pivot = Node3D.new()
	camera_pivot.position = player.position + Vector3(0, 1.5, 0)
	add_child(camera_pivot)
	camera = Camera3D.new()
	camera.position = Vector3(0, 3.8, 7.2)
	camera.look_at_from_position(camera.position, Vector3(0, 0.5, -2), Vector3.UP)
	camera_pivot.add_child(camera)
	camera.current = true

func _create_hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	course_label = Label.new()
	course_label.position = Vector2(22, 18)
	course_label.add_theme_font_size_override("font_size", 22)
	course_label.add_theme_color_override("font_color", Color.WHITE)
	course_label.text = "CREEK CROSSING  |  WASD / ARROWS MOVE  |  SPACE JUMP"
	layer.add_child(course_label)
	if DisplayServer.is_touchscreen_available():
		_create_touch_controls(layer)

func _create_touch_controls(layer: CanvasLayer) -> void:
	var controls := Control.new()
	controls.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	controls.mouse_filter = Control.MOUSE_FILTER_PASS
	layer.add_child(controls)
	_make_touch_button(controls, "◀", "move_left", Vector2(22, -112), Vector2(76, 76), Vector2(0, 1))
	_make_touch_button(controls, "▶", "move_right", Vector2(184, -112), Vector2(76, 76), Vector2(0, 1))
	_make_touch_button(controls, "▲", "move_forward", Vector2(103, -193), Vector2(76, 76), Vector2(0, 1))
	_make_touch_button(controls, "▼", "move_back", Vector2(103, -112), Vector2(76, 76), Vector2(0, 1))
	_make_touch_button(controls, "JUMP", "jump", Vector2(-116, -112), Vector2(96, 76), Vector2(1, 1))

func _make_touch_button(parent: Control, caption: String, action_name: String, offset: Vector2, button_size: Vector2, anchor: Vector2) -> void:
	var button := Button.new()
	button.text = caption
	button.position = offset
	button.size = button_size
	button.anchor_left = anchor.x
	button.anchor_right = anchor.x
	button.anchor_top = anchor.y
	button.anchor_bottom = anchor.y
	button.add_theme_font_size_override("font_size", 20)
	button.modulate = Color(1, 1, 1, 0.82)
	parent.add_child(button)
	button.button_down.connect(func(): Input.action_press(action_name))
	button.button_up.connect(func(): Input.action_release(action_name))

func _update_hud() -> void:
	if not checkpoint_reached and player.global_position.z <= 2.5:
		checkpoint_reached = true
		course_label.text = "CHECKPOINT REACHED  |  KEEP GOING"
	elif player.global_position.z <= -34.0 and not course_complete:
		course_complete = true
		course_label.text = "COURSE COMPLETE!"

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
