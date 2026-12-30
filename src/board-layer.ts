// The field's two drawing surfaces: Canvas 2D by default, and a WebGL2 textured-quad
// renderer for the large player's field when WebGL2 is available. Both draw with the
// same nearest-neighbour atlas, ghost alpha and transformation order as the original.

import { BLOCK_SCALE, canvasOf, drawBlock, blockPicture } from "./blocks.ts";

export interface BoardLayer {
    canvas: HTMLCanvasElement;
    alpha: number;
    clear(): void;
    drawCell(cell: number, size: number, x: number, y: number): void;
    drawImage(image: CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number }, x: number, y: number): void;
}

class CanvasBoardLayer implements BoardLayer {
    canvas: HTMLCanvasElement;
    context: CanvasRenderingContext2D;
    private width: number;
    private height: number;
    private _alpha = 1;

    constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
        this.canvas = canvasOf(width, height);
        this.context = this.canvas.getContext("2d")!;
    }

    get alpha() { return this._alpha; }
    set alpha(value: number) {
        this._alpha = value;
        this.context.globalAlpha = value;
    }

    clear() { this.context.clearRect(0, 0, this.width, this.height); }

    drawCell(cell: number, size: number, x: number, y: number) {
        drawBlock(this.context, cell, size, x, y);
    }

    drawImage(image: CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number }, x: number, y: number) {
        this.context.drawImage(image, x, y);
    }
}

const VERTEX = `#version 300 es
in vec2 a_pos;
in vec2 a_uv;
uniform vec2 u_size;
out vec2 v_uv;
void main() {
    v_uv = a_uv;
    vec2 clip = vec2(a_pos.x / u_size.x * 2.0 - 1.0, 1.0 - a_pos.y / u_size.y * 2.0);
    gl_Position = vec4(clip, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_texture;
uniform float u_alpha;
out vec4 color;
void main() {
    vec4 texel = texture(u_texture, v_uv);
    color = vec4(texel.rgb, texel.a * u_alpha);
}`;

function shader(gl: WebGL2RenderingContext, type: number, source: string) {
    const result = gl.createShader(type)!;
    gl.shaderSource(result, source);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(result) ?? "shader compile failed");
    return result;
}

class WebGLBoardLayer implements BoardLayer {
    canvas: HTMLCanvasElement;
    private gl: WebGL2RenderingContext;
    private program: WebGLProgram;
    private buffer: WebGLBuffer;
    private vao: WebGLVertexArrayObject;
    private atlas: WebGLTexture;
    private happy: WebGLTexture;
    private loadedImage: CanvasImageSource | null = null;
    private size: number;
    private width: number;
    private height: number;
    private _alpha = 1;
    private vertices = new Float32Array(24);
    private posLocation: number;
    private uvLocation: number;
    private sizeLocation: WebGLUniformLocation;
    private alphaLocation: WebGLUniformLocation;
    private textureLocation: WebGLUniformLocation;

    constructor(width: number, height: number, size: number, atlasSource: HTMLCanvasElement) {
        this.width = width;
        this.height = height;
        this.size = size;
        this.canvas = document.createElement("canvas");
        Object.assign(this.canvas, {
            width: Math.ceil(width * BLOCK_SCALE), height: Math.ceil(height * BLOCK_SCALE),
        });
        Object.assign(this.canvas.style, { width: `${width}px`, height: `${height}px` });
        const gl = this.canvas.getContext("webgl2", {
            alpha: true, antialias: false, premultipliedAlpha: true,
            preserveDrawingBuffer: false, powerPreference: "high-performance",
        });
        if (!gl) throw new Error("WebGL2 unavailable");
        this.gl = gl;
        const program = gl.createProgram()!;
        gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
            throw new Error(gl.getProgramInfoLog(program) ?? "program link failed");
        this.program = program;
        this.buffer = gl.createBuffer()!;
        this.vao = gl.createVertexArray()!;
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.vertices.byteLength, gl.DYNAMIC_DRAW);
        this.posLocation = gl.getAttribLocation(program, "a_pos");
        this.uvLocation = gl.getAttribLocation(program, "a_uv");
        gl.enableVertexAttribArray(this.posLocation);
        gl.vertexAttribPointer(this.posLocation, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(this.uvLocation);
        gl.vertexAttribPointer(this.uvLocation, 2, gl.FLOAT, false, 16, 8);
        this.sizeLocation = gl.getUniformLocation(program, "u_size")!;
        this.alphaLocation = gl.getUniformLocation(program, "u_alpha")!;
        this.textureLocation = gl.getUniformLocation(program, "u_texture")!;

        this.atlas = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.atlas);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasSource);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        this.happy = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.happy);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.activeTexture(gl.TEXTURE0);

        gl.useProgram(program);
        gl.uniform2f(this.sizeLocation, width, height);
        gl.uniform1i(this.textureLocation, 0);
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
    }

    get alpha() { return this._alpha; }
    set alpha(value: number) {
        this._alpha = value;
        this.gl.uniform1f(this.alphaLocation, value);
    }

    clear() {
        const gl = this.gl;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
    }

    private emit(x: number, y: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number) {
        const gl = this.gl, v = this.vertices;
        const x1 = x + w, y1 = y + h;
        v[0] = x; v[1] = y; v[2] = u0; v[3] = v0;
        v[4] = x1; v[5] = y; v[6] = u1; v[7] = v0;
        v[8] = x; v[9] = y1; v[10] = u0; v[11] = v1;
        v[12] = x1; v[13] = y; v[14] = u1; v[15] = v0;
        v[16] = x1; v[17] = y1; v[18] = u1; v[19] = v1;
        v[20] = x; v[21] = y1; v[22] = u0; v[23] = v1;
        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, v);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    drawCell(cell: number, size: number, x: number, y: number) {
        const atlas = blockPicture(size);
        if (!atlas) return;
        const gl = this.gl;
        const side = size;
        const atlasWidth = atlas.width;
        const cells = atlasWidth / (side * BLOCK_SCALE);
        const u0 = cell / cells, u1 = (cell + 1) / cells;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.atlas);
        gl.uniform1i(this.textureLocation, 0);
        gl.uniform1f(this.alphaLocation, this._alpha);
        this.emit(x, y, side, side, u0, 0, u1, 1);
    }

    drawImage(image: CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number }, x: number, y: number) {
        const width = Number(image.naturalWidth ?? image.width ?? 0);
        const height = Number(image.naturalHeight ?? image.height ?? 0);
        if (!width || !height) return;
        const gl = this.gl;
        if (this.loadedImage !== image) {
            this.loadedImage = image;
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, this.happy);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image as TexImageSource);
        }
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.happy);
        gl.uniform1i(this.textureLocation, 1);
        gl.uniform1f(this.alphaLocation, this._alpha);
        this.emit(x, y, width, height, 0, 0, 1, 1);
    }
}

/** Make a board layer. WebGL2 is used only when requested and fully usable. */
export function createBoardLayer(width: number, height: number, size: number, webgl = false): BoardLayer {
    if (webgl && typeof WebGL2RenderingContext !== "undefined") {
        const atlas = blockPicture(size);
        if (atlas) {
            try {
                return new WebGLBoardLayer(width, height, size, atlas);
            } catch (error) {
                console.warn("WebGL2 board layer unavailable, using Canvas 2D", error);
            }
        }
    }
    return new CanvasBoardLayer(width, height);
}
