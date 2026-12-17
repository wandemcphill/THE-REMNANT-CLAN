shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never;

uniform vec4 ring_color : source_color = vec4(0.84, 0.69, 0.24, 1.0);
uniform vec4 accent_color : source_color = vec4(0.22, 0.74, 0.97, 1.0);
uniform float pulse_speed : hint_range(0.0, 6.0) = 1.6;
uniform float intensity : hint_range(0.0, 1.5) = 0.42;

void fragment() {
	vec2 centered = UV * 2.0 - 1.0;
	float dist = length(centered);
	float angle = atan(centered.y, centered.x);

	// Concentric broadcast rings
	float rings = smoothstep(0.92, 0.99, sin(dist * 26.0 - TIME * pulse_speed));
	// Subtle radial sweep rays
	float sweep = pow(max(0.0, cos(angle * 6.0 - TIME * pulse_speed * 0.65)), 8.0);
	float mask = smoothstep(1.0, 0.78, dist) * smoothstep(0.18, 0.34, dist);

	vec3 col = mix(ring_color.rgb, accent_color.rgb, 0.5 + 0.5 * sin(dist * 8.0 - TIME * 1.1));
	float glow = (rings * 0.75 + sweep * 0.45) * mask * intensity;
	ALBEDO = col * glow;
	ALPHA = clamp(glow, 0.0, 0.85);
}
